const test = require("node:test");
const assert = require("node:assert/strict");

const loadModule = () => import("../../src/helpers/transcriptionDeadline.js");

test("allows longer recordings more time", async () => {
  const { getTranscriptionTimeoutMs } = await loadModule();

  assert.equal(getTranscriptionTimeoutMs(5), 65_000);
  assert.equal(getTranscriptionTimeoutMs(600), 660_000);
});

test("uses a generous limit when the duration is unknown", async () => {
  const { getTranscriptionTimeoutMs } = await loadModule();

  assert.equal(getTranscriptionTimeoutMs(null), 300_000);
  assert.equal(getTranscriptionTimeoutMs(undefined), 300_000);
  assert.equal(getTranscriptionTimeoutMs(Number.NaN), 300_000);
});

test("aborts with a TIMEOUT error once the limit passes", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { startTranscriptionDeadline } = await loadModule();

  const deadline = startTranscriptionDeadline({ durationSeconds: 5 });
  t.mock.timers.tick(64_999);
  assert.equal(deadline.signal.aborted, false);
  t.mock.timers.tick(1);

  assert.equal(deadline.signal.aborted, true);
  assert.equal(deadline.signal.reason.code, "TIMEOUT");
});

test("does not abort after being cleared", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { startTranscriptionDeadline } = await loadModule();

  const deadline = startTranscriptionDeadline({ durationSeconds: 5 });
  deadline.clear();
  t.mock.timers.tick(1_000_000);

  assert.equal(deadline.signal.aborted, false);
});

test("aborts when the caller cancels", async () => {
  const { startTranscriptionDeadline } = await loadModule();
  const caller = new AbortController();

  const deadline = startTranscriptionDeadline({ durationSeconds: 5, signal: caller.signal });
  caller.abort();
  deadline.clear();

  assert.equal(deadline.signal.aborted, true);
  assert.notEqual(deadline.signal.reason.code, "TIMEOUT");
});
