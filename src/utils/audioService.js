import logger from "./logger";

/** Starts Chromium's audio service by opening an audio output for a moment. */
export async function startAudioService(AudioContextClass = globalThis.AudioContext) {
  try {
    const context = new AudioContextClass();
    await context.close();
  } catch (error) {
    logger.debug(
      "Audio service could not be started in advance",
      { error: error.message },
      "audio"
    );
  }
}
