const test = require("node:test");
const assert = require("node:assert/strict");
require("../support/rendererImports");

/** An AudioManager whose microphone opens only when the test calls openMicrophone(). */
async function createManager(t) {
  const microphone = Promise.withResolvers();
  const counts = { opened: 0, released: 0, recorders: 0, discarded: 0, errors: 0 };
  const track = { getSettings: () => ({}), stop: () => counts.released++ };
  const stream = { getAudioTracks: () => [], getTracks: () => [track] };

  globalThis.testSettings = { cloudTranscriptionProvider: "openai" };
  globalThis.window = { addEventListener() {}, removeEventListener() {}, electronAPI: {} };
  Object.defineProperty(globalThis.navigator, "mediaDevices", {
    configurable: true,
    value: {
      addEventListener() {},
      removeEventListener() {},
      getUserMedia: () => {
        counts.opened++;
        return microphone.promise;
      },
    },
  });
  globalThis.MediaRecorder = class {
    state = "inactive";
    constructor() {
      counts.recorders++;
    }
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
    }
  };
  t.after(() => {
    delete globalThis.navigator.mediaDevices;
    delete globalThis.MediaRecorder;
    delete globalThis.window;
    delete globalThis.testSettings;
  });

  const { default: AudioManager } = await import("../../src/helpers/audioManager.js");
  const manager = new AudioManager();
  manager.setCallbacks({
    onStartDiscarded: () => counts.discarded++,
    onError: () => counts.errors++,
  });
  return {
    manager,
    counts,
    openMicrophone: () => microphone.resolve(stream),
    failMicrophone: () => microphone.reject(new Error("no microphone")),
  };
}

test("a stop before the microphone is open discards the recording", async (t) => {
  const { manager, counts, openMicrophone } = await createManager(t);

  const starting = manager.startRecording();
  assert.equal(manager.stopRecording(), false);
  openMicrophone();

  assert.equal(await starting, false);
  assert.deepEqual(manager.getState(), { isRecording: false, isProcessing: false });
  assert.deepEqual(counts, { opened: 1, released: 1, recorders: 0, discarded: 1, errors: 0 });
});

test("a new start after an early stop keeps the recording", async (t) => {
  const { manager, counts, openMicrophone } = await createManager(t);

  const starting = manager.startRecording();
  manager.stopRecording();
  assert.equal(await manager.startRecording(), false);
  openMicrophone();

  assert.equal(await starting, true);
  assert.equal(manager.getState().isRecording, true);
  assert.deepEqual(counts, { opened: 1, released: 0, recorders: 1, discarded: 0, errors: 0 });
  assert.equal(manager.stopRecording(), true);
});

test("an early stop does not affect the next recording", async (t) => {
  const { manager, openMicrophone } = await createManager(t);

  const discarded = manager.startRecording();
  manager.stopRecording();
  openMicrophone();
  await discarded;

  assert.equal(await manager.startRecording(), true);
});

test("a stop without a recording does not affect the next one", async (t) => {
  const { manager, openMicrophone } = await createManager(t);

  manager.stopRecording();
  openMicrophone();

  assert.equal(await manager.startRecording(), true);
});

test("a microphone error is still reported after an early stop", async (t) => {
  const { manager, counts, failMicrophone } = await createManager(t);

  const starting = manager.startRecording();
  manager.stopRecording();
  failMicrophone();

  assert.equal(await starting, false);
  assert.equal(counts.errors, 1);
  assert.equal(counts.discarded, 0);
});

test("a cleanup before the microphone is open releases it", async (t) => {
  const { manager, counts, openMicrophone } = await createManager(t);

  const starting = manager.startRecording();
  manager.cleanup();
  openMicrophone();

  assert.equal(await starting, false);
  assert.equal(counts.released, 1);
  assert.equal(counts.recorders, 0);
});
