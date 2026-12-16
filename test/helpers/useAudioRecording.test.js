const test = require("node:test");
const assert = require("node:assert/strict");
require("../support/rendererImports");

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

test("releasing the hotkey before the microphone is open leaves no recording running", async (t) => {
  const microphone = Promise.withResolvers();
  const handlers = {};
  const counts = { released: 0, recorders: 0, discarded: 0, cancelHotkeys: 0 };
  const track = { getSettings: () => ({}), stop: () => counts.released++ };

  globalThis.testSettings = { cloudTranscriptionProvider: "openai" };
  globalThis.window = {
    addEventListener() {},
    electronAPI: {
      onToggleDictation: () => {},
      onStartDictation: (handler) => void (handlers.start = handler),
      onStopDictation: (handler) => void (handlers.stop = handler),
      registerCancelHotkey: () => counts.cancelHotkeys++,
    },
  };
  Object.defineProperty(globalThis.navigator, "mediaDevices", {
    configurable: true,
    value: { addEventListener() {}, getUserMedia: () => microphone.promise },
  });
  globalThis.MediaRecorder = class {
    constructor() {
      counts.recorders++;
    }
    start() {}
  };
  t.after(() => {
    delete globalThis.navigator.mediaDevices;
    delete globalThis.MediaRecorder;
    delete globalThis.window;
    delete globalThis.testSettings;
  });

  const { useAudioRecording } = await import("../../src/hooks/useAudioRecording.js");
  useAudioRecording(() => {}, { onStartDiscarded: () => counts.discarded++ });

  handlers.start();
  await settle();
  handlers.stop();
  microphone.resolve({ getAudioTracks: () => [track], getTracks: () => [track] });
  await settle();

  assert.deepEqual(counts, { released: 1, recorders: 0, discarded: 1, cancelHotkeys: 0 });
});
