const test = require("node:test");
const assert = require("node:assert/strict");
require("../support/rendererImports");

/** Starts one recording and returns what was asked of the microphone and the recorder. */
async function startRecording(settings) {
  const asked = {};
  const stream = { getAudioTracks: () => [], getTracks: () => [] };
  globalThis.testSettings = { cloudTranscriptionProvider: "openai", ...settings };
  globalThis.window = { addEventListener() {}, electronAPI: {} };
  Object.defineProperty(globalThis.navigator, "mediaDevices", {
    configurable: true,
    value: {
      addEventListener() {},
      enumerateDevices: async () => [],
      getUserMedia: async (constraints) => {
        asked.constraints = constraints;
        return stream;
      },
    },
  });
  globalThis.MediaRecorder = class {
    constructor(...args) {
      asked.recorderArguments = args;
    }
    start() {}
  };

  try {
    const { default: AudioManager } = await import("../../src/helpers/audioManager.js");
    asked.didStart = await new AudioManager().startRecording();
    return { ...asked, stream };
  } finally {
    delete globalThis.navigator.mediaDevices;
    delete globalThis.MediaRecorder;
    delete globalThis.window;
    delete globalThis.testSettings;
  }
}

for (const settings of [{}, { preferBuiltInMic: true }, { selectedMicDeviceId: "usb-mic" }]) {
  test(`records unprocessed stereo in full quality with ${JSON.stringify(settings)}`, async () => {
    const { didStart, constraints, recorderArguments, stream } = await startRecording(settings);

    assert.equal(didStart, true);
    const { deviceId: _deviceId, ...quality } = constraints.audio;
    assert.deepEqual(quality, {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 2,
    });
    // No options: the browser's own bit rate, which is 128 kbps
    assert.deepEqual(recorderArguments, [stream]);
  });
}
