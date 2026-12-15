const test = require("node:test");
const assert = require("node:assert/strict");

function createFakeAudioContextClass({ failOnAnalyser = false } = {}) {
  const contexts = [];
  class FakeAudioContext {
    constructor() {
      this.closed = false;
      contexts.push(this);
    }
    createAnalyser() {
      if (failOnAnalyser) throw new Error("analyser unavailable");
      return {
        fftSize: 0,
        // 160 => amplitude (160 - 128) / 128 = 0.25
        getByteTimeDomainData: (data) => data.fill(160),
      };
    }
    createMediaStreamSource() {
      return { connect: () => {} };
    }
    async close() {
      this.closed = true;
    }
  }
  return { FakeAudioContext, contexts };
}

test("records audio levels until stopped, then releases the timer and context", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { startSpeechGateMonitor } = await import("../../src/helpers/speechGateMonitor.js");
  const { FakeAudioContext, contexts } = createFakeAudioContextClass();

  const monitor = startSpeechGateMonitor({}, FakeAudioContext);
  t.mock.timers.tick(300);
  assert.equal(monitor.state.windowCount, 3);
  assert.equal(monitor.state.peakAmplitude, 0.25);

  monitor.stop();
  t.mock.timers.tick(1000);
  assert.equal(monitor.state.windowCount, 3);
  assert.equal(contexts[0].closed, true);
});

test("a stopped monitor does not affect the next recording", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { startSpeechGateMonitor } = await import("../../src/helpers/speechGateMonitor.js");
  const { FakeAudioContext } = createFakeAudioContextClass();

  const cancelled = startSpeechGateMonitor({}, FakeAudioContext);
  t.mock.timers.tick(100);
  cancelled.stop();
  const next = startSpeechGateMonitor({}, FakeAudioContext);
  t.mock.timers.tick(200);

  assert.equal(cancelled.state.windowCount, 1);
  assert.equal(next.state.windowCount, 2);
  next.stop();
});

test("closes the audio context when setup fails", async () => {
  const { startSpeechGateMonitor } = await import("../../src/helpers/speechGateMonitor.js");
  const { FakeAudioContext, contexts } = createFakeAudioContextClass({ failOnAnalyser: true });

  assert.throws(() => startSpeechGateMonitor({}, FakeAudioContext), /analyser unavailable/);
  assert.equal(contexts[0].closed, true);
});
