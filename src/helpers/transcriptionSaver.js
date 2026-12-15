import logger from "../utils/logger";
import { getSettings } from "../stores/settingsStore";

/** Saves transcriptions to the history, together with the latest recording. */
class TranscriptionSaver {
  constructor() {
    this.audioBlob = null;
    this.audioMetadata = null;
  }

  forgetAudio() {
    this.audioBlob = null;
    this.audioMetadata = null;
  }

  async save(text, rawText = null) {
    if (!getSettings().dataRetentionEnabled) {
      logger.debug("Skipping transcription save — data retention disabled", {}, "audio");
      this.forgetAudio();
      return true;
    }

    try {
      const result = await window.electronAPI?.saveTranscription(text, rawText);

      // Save audio if we have a captured blob and the transcription was saved successfully
      if (result?.id && this.audioBlob) {
        try {
          const arrayBuffer = await this.audioBlob.arrayBuffer();
          await window.electronAPI?.saveTranscriptionAudio(
            result.id,
            arrayBuffer,
            this.audioMetadata
          );
        } catch (audioErr) {
          // Non-blocking: transcription is saved even if audio save fails
          logger.warn("Failed to save transcription audio", { error: audioErr.message }, "audio");
        }
        this.forgetAudio();
      }

      const limit = getSettings().historyDisplayLimit;
      if (typeof limit === "number" && limit >= 1) {
        window.electronAPI?.pruneTranscriptions?.(limit).catch(() => {});
      }
      return true;
    } catch (error) {
      return false;
    }
  }

  async saveFailed(errorMessage, errorCode = null, metadata = {}) {
    if (!getSettings().dataRetentionEnabled) {
      logger.debug("Skipping failed transcription save — data retention disabled", {}, "audio");
      this.forgetAudio();
      return;
    }

    try {
      const result = await window.electronAPI?.saveTranscription("", null, {
        status: "failed",
        errorMessage,
        errorCode,
      });
      if (result?.id && this.audioBlob) {
        try {
          const durationMs = metadata?.durationSeconds
            ? Math.round(metadata.durationSeconds * 1000)
            : null;
          const arrayBuffer = await this.audioBlob.arrayBuffer();
          await window.electronAPI?.saveTranscriptionAudio(result.id, arrayBuffer, {
            durationMs,
            provider: null,
            model: null,
          });
        } catch (audioErr) {
          logger.warn(
            "Failed to save audio for failed transcription",
            {
              error: audioErr.message,
            },
            "audio"
          );
        }
        this.forgetAudio();
      }
    } catch (error) {
      logger.error(
        "Failed to save failed transcription record",
        {
          error: error.message,
        },
        "audio"
      );
    }
  }
}

export default TranscriptionSaver;
