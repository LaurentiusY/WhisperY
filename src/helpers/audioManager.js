import logger from "../utils/logger";
import { isBuiltInMicrophone } from "../utils/audioDeviceUtils";
import { getLocalSpeechGateDecision } from "./localSpeechGate";
import { startSpeechGateMonitor } from "./speechGateMonitor";
import { prepareCues } from "../utils/dictationCues";
import TranscriptionClient from "./transcriptionClient";
import TranscriptionSaver from "./transcriptionSaver";
import { getSettings } from "../stores/settingsStore";

class AudioManager {
  constructor() {
    this.mediaRecorder = null;
    this.audioChunks = [];
    this.isRecording = false;
    this.isProcessing = false;
    this._isStarting = false;
    this._stopRequested = false;
    this.onStateChange = null;
    this.onStartDiscarded = null;
    this.onError = null;
    this.onTranscriptionComplete = null;
    this.transcriptionClient = new TranscriptionClient();
    this.transcriptionSaver = new TranscriptionSaver();
    this._onDeviceChange = () => {
      this.cachedMicDeviceId = null;
    };
    globalThis.navigator?.mediaDevices?.addEventListener("devicechange", this._onDeviceChange);
    this.recordingStartTime = null;
    this.cachedMicDeviceId = null;
    this._localSpeechGateState = null;
    this._speechGateMonitor = null;
    this._activeTranscription = null;
  }

  setCallbacks({ onStateChange, onStartDiscarded, onError, onTranscriptionComplete }) {
    this.onStateChange = onStateChange;
    this.onStartDiscarded = onStartDiscarded;
    this.onError = onError;
    this.onTranscriptionComplete = onTranscriptionComplete;
  }

  /**
   * Does the slow parts of a first recording in advance: starting Chromium's audio
   * service and finding the microphone. Does not open the microphone.
   */
  async warmUp() {
    await Promise.all([prepareCues(), this.getAudioConstraints()]);
  }

  async getAudioConstraints() {
    const { preferBuiltInMic: preferBuiltIn, selectedMicDeviceId: selectedDeviceId } =
      getSettings();

    // All browser audio processing disabled to avoid OS-level side-effects.
    // AGC off: Chromium's AGC on Windows mutates the system mic volume via WASAPI (#476).
    // Echo cancellation and noise suppression off to avoid latency and speech distortion.
    // Stereo and the browser's bit rate (128 kbps): quality matters more than a small upload.
    const noProcessing = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 2,
    };

    if (preferBuiltIn) {
      if (this.cachedMicDeviceId) {
        logger.debug(
          "Using cached microphone device ID",
          { deviceId: this.cachedMicDeviceId },
          "audio"
        );
        return { audio: { deviceId: { exact: this.cachedMicDeviceId }, ...noProcessing } };
      }

      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const audioInputs = devices.filter((d) => d.kind === "audioinput");
        const builtInMic = audioInputs.find((d) => isBuiltInMicrophone(d.label));

        if (builtInMic) {
          this.cachedMicDeviceId = builtInMic.deviceId;
          logger.debug(
            "Using built-in microphone (cached for next time)",
            { deviceId: builtInMic.deviceId, label: builtInMic.label },
            "audio"
          );
          return { audio: { deviceId: { exact: builtInMic.deviceId }, ...noProcessing } };
        }
      } catch (error) {
        logger.debug(
          "Failed to enumerate devices for built-in mic detection",
          { error: error.message },
          "audio"
        );
      }
    }

    if (!preferBuiltIn && selectedDeviceId) {
      logger.debug("Using selected microphone", { deviceId: selectedDeviceId }, "audio");
      return { audio: { deviceId: { exact: selectedDeviceId }, ...noProcessing } };
    }

    logger.debug("Using default microphone", {}, "audio");
    return { audio: noProcessing };
  }

  async startRecording() {
    // The last request counts: a new start takes back a stop that came while starting
    this._stopRequested = false;
    if (this._isStarting) return false;

    this._isStarting = true;
    try {
      if (this.isRecording || this.isProcessing || this.mediaRecorder?.state === "recording") {
        return false;
      }

      const constraints = await this.getAudioConstraints();
      const micStream = await navigator.mediaDevices.getUserMedia(constraints);

      if (this._stopRequested) {
        micStream.getTracks().forEach((track) => track.stop());
        logger.info("Stopped before the microphone was ready", {}, "audio");
        this.onStartDiscarded?.();
        return false;
      }

      const audioTrack = micStream.getAudioTracks()[0];
      if (audioTrack) {
        const settings = audioTrack.getSettings();
        logger.info(
          "Recording started with microphone",
          {
            label: audioTrack.label,
            deviceId: settings.deviceId?.slice(0, 20) + "...",
            sampleRate: settings.sampleRate,
            channelCount: settings.channelCount,
          },
          "audio"
        );
      }

      try {
        this._speechGateMonitor = startSpeechGateMonitor(micStream);
        this._localSpeechGateState = this._speechGateMonitor.state;
      } catch (e) {
        logger.warn("Audio level gate setup failed, skipping", { error: e.message }, "audio");
        this._localSpeechGateState = null;
      }

      this.mediaRecorder = new MediaRecorder(micStream);
      this.audioChunks = [];
      this.recordingStartTime = Date.now();
      this.recordingMimeType = this.mediaRecorder.mimeType || "audio/webm";

      this.mediaRecorder.ondataavailable = (event) => {
        this.audioChunks.push(event.data);
      };

      this.mediaRecorder.onstop = async () => {
        this._stopSpeechGateMonitor();
        // All audio is captured by now; release the mic instead of holding it while transcribing
        micStream.getTracks().forEach((track) => track.stop());

        this.isRecording = false;
        this.isProcessing = true;
        this.onStateChange?.({ isRecording: false, isProcessing: true });

        const audioBlob = new Blob(this.audioChunks, { type: this.recordingMimeType });
        this.transcriptionSaver.audioBlob = audioBlob;

        logger.info(
          "Recording stopped",
          {
            blobSize: audioBlob.size,
            blobType: audioBlob.type,
            chunksCount: this.audioChunks.length,
          },
          "audio"
        );

        const durationSeconds = this.recordingStartTime
          ? (Date.now() - this.recordingStartTime) / 1000
          : null;
        this.recordingStartTime = null;
        await this.processAudio(audioBlob, { durationSeconds });
      };

      this.mediaRecorder.start();
      this.isRecording = true;

      this.onStateChange?.({ isRecording: true, isProcessing: false });
      this.transcriptionClient.preconnect();

      return true;
    } catch (error) {
      this._stopSpeechGateMonitor();

      let errorTitle = "Recording Error";
      let errorDescription = `Failed to access microphone: ${error.message}`;

      if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
        errorTitle = "Microphone Access Denied";
        errorDescription =
          "Please grant microphone permission in your system settings and try again.";
      } else if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
        errorTitle = "No Microphone Found";
        errorDescription = "No microphone was detected. Please connect a microphone and try again.";
      } else if (error.name === "NotReadableError" || error.name === "TrackStartError") {
        errorTitle = "Microphone In Use";
        errorDescription =
          "The microphone is being used by another application. Please close other apps and try again.";
      }

      this.onError?.({
        title: errorTitle,
        description: errorDescription,
      });
      return false;
    } finally {
      this._isStarting = false;
    }
  }

  /** Before the microphone is open, this discards the recording that is being started. */
  stopRecording() {
    if (this._isStarting) {
      this._stopRequested = true;
      return false;
    }
    if (this.mediaRecorder?.state === "recording") {
      this.mediaRecorder.stop();
      return true;
    }
    return false;
  }

  _stopSpeechGateMonitor() {
    this._speechGateMonitor?.stop();
    this._speechGateMonitor = null;
  }

  cancelRecording() {
    if (this.mediaRecorder && this.mediaRecorder.state === "recording") {
      this._stopSpeechGateMonitor();
      this._localSpeechGateState = null;

      this.mediaRecorder.onstop = () => {
        this.isRecording = false;
        this.isProcessing = false;
        this.audioChunks = [];
        this.recordingStartTime = null;
        this.onStateChange?.({ isRecording: false, isProcessing: false });
      };

      this.mediaRecorder.stop();

      if (this.mediaRecorder.stream) {
        this.mediaRecorder.stream.getTracks().forEach((track) => track.stop());
      }

      return true;
    }
    return false;
  }

  cancelProcessing() {
    if (this.isProcessing) {
      this._activeTranscription?.abort();
      this._activeTranscription = null;
      this.transcriptionSaver.audioBlob = null;
      this.isProcessing = false;
      this.onStateChange?.({ isRecording: false, isProcessing: false });
      return true;
    }
    return false;
  }

  async processAudio(audioBlob, metadata = {}) {
    const pipelineStart = performance.now();
    const settings = getSettings();
    const speechGateDecision = getLocalSpeechGateDecision(this._localSpeechGateState);
    this._localSpeechGateState = null;

    if (speechGateDecision.skip && speechGateDecision.reason === "silence") {
      logger.info(
        "Speech gate skipped transcription",
        {
          reason: speechGateDecision.reason,
          peakRms: speechGateDecision.peakRms?.toFixed(4),
          peakAmplitude: speechGateDecision.peakAmplitude?.toFixed(4),
          speechWindowCount: speechGateDecision.speechWindowCount,
          maxConsecutiveSpeechWindows: speechGateDecision.maxConsecutiveSpeechWindows,
        },
        "audio"
      );
      this.isProcessing = false;
      this.onStateChange?.({ isRecording: false, isProcessing: false });
      this.onTranscriptionComplete?.({ success: true, text: "" });
      return;
    }

    // Each run has its own controller, so a cancelled run can never be mistaken for a newer one
    const transcription = new AbortController();
    this._activeTranscription = transcription;

    try {
      const activeModel = this.transcriptionClient.getTranscriptionModel();
      const result = await this.processWithOpenAIAPI(audioBlob, {
        ...metadata,
        signal: transcription.signal,
      });

      if (transcription.signal.aborted) {
        return;
      }

      this.transcriptionSaver.audioMetadata = {
        durationMs: metadata?.durationSeconds
          ? Math.round(metadata.durationSeconds * 1000)
          : Math.round(performance.now() - pipelineStart),
        provider: result?.source || "cloud",
        model: activeModel || null,
      };

      this.onTranscriptionComplete?.(result);

      const roundTripDurationMs = Math.round(performance.now() - pipelineStart);

      const timingData = {
        mode: "cloud",
        model: activeModel,
        audioDurationMs: metadata.durationSeconds
          ? Math.round(metadata.durationSeconds * 1000)
          : null,
        roundTripDurationMs,
        audioSizeBytes: audioBlob.size,
        audioFormat: audioBlob.type,
        outputTextLength: result?.text?.length,
        transcriptionProcessingDurationMs:
          result?.timings?.transcriptionProcessingDurationMs ?? null,
      };

      logger.info("Pipeline timing", timingData, "performance");
    } catch (error) {
      const errorAtMs = Math.round(performance.now() - pipelineStart);

      if (transcription.signal.aborted) {
        logger.info("Transcription cancelled", { errorAtMs }, "performance");
        return;
      }

      logger.error(
        "Pipeline failed",
        {
          errorAtMs,
          error: error.message,
        },
        "performance"
      );

      if (error.message !== "No audio detected") {
        this.onError?.({
          title: "Transcription Error",
          description: `Transcription failed: ${error.message}`,
          code: error.code,
        });

        // Save failed transcription with audio so the user can retry later
        if (this.transcriptionSaver.audioBlob) {
          this.transcriptionSaver.saveFailed(error.message, error.code || null, metadata);
        }
      }
    } finally {
      if (this._activeTranscription === transcription) {
        this._activeTranscription = null;
        this.isProcessing = false;
        this.onStateChange?.({ isRecording: false, isProcessing: false });
      }
    }
  }

  processWithOpenAIAPI(audioBlob, metadata) {
    return this.transcriptionClient.transcribe(audioBlob, metadata);
  }

  saveTranscription(text, rawText) {
    return this.transcriptionSaver.save(text, rawText);
  }

  async safePaste(text, options = {}) {
    try {
      await window.electronAPI?.pasteText(text, options);
      return true;
    } catch (error) {
      const message =
        error?.message ??
        (typeof error?.toString === "function" ? error.toString() : String(error));
      this.onError?.({
        title: "Paste Error",
        description: `Failed to paste text. ${message}`,
      });
      return false;
    }
  }

  getState() {
    return {
      isRecording: this.isRecording,
      isProcessing: this.isProcessing,
    };
  }

  cleanup() {
    this._activeTranscription?.abort();
    this._activeTranscription = null;
    this.transcriptionSaver.forgetAudio();
    this.stopRecording();
    this.onStateChange = null;
    this.onStartDiscarded = null;
    this.onError = null;
    this.onTranscriptionComplete = null;
    this.transcriptionClient.cleanup();
    globalThis.navigator?.mediaDevices?.removeEventListener("devicechange", this._onDeviceChange);
  }
}

export default AudioManager;
