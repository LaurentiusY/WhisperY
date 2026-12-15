import { createLocalSpeechGateState, recordLocalSpeechWindow } from "./localSpeechGate.js";

const SAMPLE_INTERVAL_MS = 100;
const FFT_SIZE = 2048;
const PCM_MIDPOINT = 128;

const measureLevels = (samples) => {
  let sumOfSquares = 0;
  let peak = 0;
  for (const sample of samples) {
    const amplitude = (sample - PCM_MIDPOINT) / PCM_MIDPOINT;
    sumOfSquares += amplitude * amplitude;
    peak = Math.max(peak, Math.abs(amplitude));
  }
  return { rms: Math.sqrt(sumOfSquares / samples.length), peak };
};

/**
 * Samples the microphone level while recording so silent clips can be skipped.
 * Each monitor owns its timer and audio context; call stop() when the recording
 * ends for any reason, including cancellation.
 * @param {MediaStream} stream
 * @returns {{ state: object, stop: () => void }}
 */
export const startSpeechGateMonitor = (stream, AudioContextClass = globalThis.AudioContext) => {
  const context = new AudioContextClass();
  const closeContext = () => {
    context.close().catch(() => {});
  };

  try {
    const analyser = context.createAnalyser();
    analyser.fftSize = FFT_SIZE;
    context.createMediaStreamSource(stream).connect(analyser);

    const state = createLocalSpeechGateState();
    const samples = new Uint8Array(FFT_SIZE);
    const timer = setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      const { rms, peak } = measureLevels(samples);
      recordLocalSpeechWindow(state, rms, peak);
    }, SAMPLE_INTERVAL_MS);

    return {
      state,
      stop: () => {
        clearInterval(timer);
        closeContext();
      },
    };
  } catch (error) {
    closeContext();
    throw error;
  }
};
