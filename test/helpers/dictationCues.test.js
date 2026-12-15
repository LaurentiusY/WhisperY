const test = require("node:test");
const assert = require("node:assert/strict");
require("../support/rendererImports");

const contexts = [];

class FakeAudioContext {
  constructor() {
    this.state = "running";
    this.currentTime = 0;
    this.oscillators = [];
    contexts.push(this);
  }
  async resume() {
    this.state = "running";
  }
  async suspend() {
    this.state = "suspended";
  }
  async close() {
    this.state = "closed";
  }
  createGain() {
    const gain = {
      setValueAtTime() {},
      linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {},
    };
    return { gain, connect() {} };
  }
  createOscillator() {
    const oscillator = { frequency: { setValueAtTime() {} }, connect() {}, start() {}, stop() {} };
    this.oscillators.push(oscillator);
    return oscillator;
  }
  endAll() {
    this.oscillators.splice(0).forEach((oscillator) => oscillator.onended?.());
  }
}

globalThis.window = { AudioContext: FakeAudioContext, electronAPI: {} };
globalThis.testSettings = { audioCuesEnabled: true };

test("preparing creates the audio output without starting it", async () => {
  const { prepareCues } = await import("../../src/utils/dictationCues.js");

  await prepareCues();
  assert.equal(contexts.length, 1);
  assert.equal(contexts[0].state, "suspended");
});

test("preparing does not fail without an audio device", async () => {
  const { prepareCues } = await import("../../src/utils/dictationCues.js");
  const { AudioContext } = globalThis.window;
  const [context] = contexts;
  context.state = "closed"; // makes the next use create a new one
  globalThis.window.AudioContext = class {
    constructor() {
      throw new Error("no audio device");
    }
  };

  await prepareCues();

  globalThis.window.AudioContext = AudioContext;
  context.state = "suspended";
});

test("the audio output stops once a cue has ended", async () => {
  const { playStartCue } = await import("../../src/utils/dictationCues.js");

  await playStartCue();
  assert.equal(contexts[0].state, "running");

  contexts[0].endAll();
  assert.equal(contexts[0].state, "suspended");
});

test("a cue that ends does not silence a newer one", async () => {
  const { playStartCue, playStopCue } = await import("../../src/utils/dictationCues.js");
  const [context] = contexts;

  await playStartCue();
  const firstCue = context.oscillators.splice(0);
  await playStopCue();
  firstCue.forEach((oscillator) => oscillator.onended?.());
  assert.equal(context.state, "running");

  context.endAll();
  assert.equal(context.state, "suspended");
  assert.equal(contexts.length, 1, "the context is reused");
});

test("a cue is heard even if the output is just being stopped", async () => {
  const { playStartCue, playStopCue } = await import("../../src/utils/dictationCues.js");
  const [context] = contexts;
  const calls = [];
  context.suspend = async () => calls.push("suspend");
  context.resume = async () => {
    calls.push("resume");
    context.state = "running";
  };

  await playStartCue();
  context.endAll(); // the state stays "running" until the browser has stopped the output
  await playStopCue();
  assert.deepEqual(calls, ["resume", "suspend", "resume"]);
});
