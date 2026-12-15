const BASE_TIMEOUT_MS = 60_000;
const UNKNOWN_DURATION_TIMEOUT_MS = 300_000;

/**
 * Slow self-hosted servers can need about as long as the recording itself,
 * so the limit grows with the audio.
 * @param {number | null | undefined} durationSeconds
 * @returns {number}
 */
export const getTranscriptionTimeoutMs = (durationSeconds) =>
  Number.isFinite(durationSeconds)
    ? BASE_TIMEOUT_MS + Math.round(durationSeconds * 1000)
    : UNKNOWN_DURATION_TIMEOUT_MS;

const createTimeoutError = (timeoutMs) => {
  const error = new Error(`No response after ${Math.round(timeoutMs / 1000)} seconds`);
  error.code = "TIMEOUT";
  return error;
};

/**
 * Creates a signal that aborts when the caller cancels or the time limit passes.
 * Call clear() once the request settles.
 * @param {{ durationSeconds?: number | null, signal?: AbortSignal }} options
 * @returns {{ signal: AbortSignal, clear: () => void }}
 */
export const startTranscriptionDeadline = ({ durationSeconds, signal } = {}) => {
  const timeoutMs = getTranscriptionTimeoutMs(durationSeconds);
  const timeoutController = new AbortController();
  const timer = setTimeout(
    () => timeoutController.abort(createTimeoutError(timeoutMs)),
    timeoutMs
  );

  return {
    signal: signal
      ? AbortSignal.any([signal, timeoutController.signal])
      : timeoutController.signal,
    clear: () => clearTimeout(timer),
  };
};
