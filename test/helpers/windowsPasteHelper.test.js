const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const Module = require("node:module");

const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "./debugLogger") return { warn() {}, debug() {} };
  return originalLoad.call(this, request, ...rest);
};
const WindowsPasteHelper = require("../../src/helpers/windowsPasteHelper");
Module._load = originalLoad;

class FakeProcess extends EventEmitter {
  constructor() {
    super();
    this.written = [];
    this.killed = false;
    this.stdout = new EventEmitter();
    this.stdin = Object.assign(new EventEmitter(), { write: (text) => this.written.push(text) });
  }
  kill() {
    this.killed = true;
  }
  say(text) {
    this.stdout.emit("data", Buffer.from(text));
  }
}

function setup({ binaryPath = "helper.exe", timeoutMs = 1000 } = {}) {
  const processes = [];
  const helper = new WindowsPasteHelper({
    resolveBinary: () => binaryPath,
    timeoutMs,
    spawn: () => {
      processes.push(new FakeProcess());
      return processes.at(-1);
    },
  });
  return { helper, processes };
}

test("starting the helper does not paste", () => {
  const { helper, processes } = setup();
  helper.start();
  assert.deepEqual(processes[0].written, []);
});

test("one process serves several pastes", async () => {
  const { helper, processes } = setup();
  helper.start();
  processes[0].say("READY\r\n");

  for (let i = 0; i < 2; i++) {
    const outcome = helper.paste();
    processes[0].say("PASTE_OK\r\n");
    assert.equal(await outcome, "pasted");
  }
  assert.equal(processes.length, 1);
  assert.deepEqual(processes[0].written, ["PASTE\n", "PASTE\n"]);
});

test("a paste starts the helper if it is not running", async () => {
  const { helper, processes } = setup();
  const outcome = helper.paste();
  processes[0].say("REA");
  processes[0].say("DY\r\nPASTE_OK\r\n");
  assert.equal(await outcome, "pasted");
});

test("reports not-sent when no key was pressed, so that a fallback is safe", async (t) => {
  await t.test("the helper is missing", async () => {
    assert.equal(await setup({ binaryPath: null }).helper.paste(), "not-sent");
  });

  await t.test("Windows refused the key presses", async () => {
    const { helper, processes } = setup();
    const outcome = helper.paste();
    processes[0].say("READY\r\nNOT_SENT 5\r\n");
    assert.equal(await outcome, "not-sent");
  });

  await t.test("the helper cannot be started", async () => {
    const { helper, processes } = setup();
    const outcome = helper.paste();
    processes[0].emit("error", new Error("blocked"));
    assert.equal(await outcome, "not-sent");
  });

  await t.test("the helper ended before it was ready", async () => {
    const { helper, processes } = setup();
    const outcome = helper.paste();
    processes[0].emit("close", 1);
    assert.equal(await outcome, "not-sent");
  });
});

test("reports unknown when the key may have been pressed, so that nothing is pasted twice", async (t) => {
  await t.test("the helper ended without an answer", async () => {
    const { helper, processes } = setup();
    const outcome = helper.paste();
    processes[0].say("READY\r\n");
    processes[0].emit("close", 1);
    assert.equal(await outcome, "unknown");
  });

  await t.test("the helper does not answer", async () => {
    const { helper, processes } = setup({ timeoutMs: 5 });
    const outcome = helper.paste();
    processes[0].say("READY\r\n");
    assert.equal(await outcome, "unknown");
    assert.equal(processes[0].killed, true);
  });
});

test("a helper that ended is replaced for the next paste", async () => {
  const { helper, processes } = setup();
  helper.start();
  processes[0].emit("close", 1);

  const outcome = helper.paste();
  processes[1].say("READY\r\nPASTE_OK\r\n");
  assert.equal(await outcome, "pasted");
});

test("a write to a helper that just ended does not crash the app", async () => {
  const { helper, processes } = setup();
  const outcome = helper.paste();
  processes[0].stdin.emit("error", new Error("EPIPE"));
  processes[0].emit("close", 1);
  assert.equal(await outcome, "not-sent");
});

test("stop ends the process", () => {
  const { helper, processes } = setup();
  helper.start();
  helper.stop();
  assert.equal(processes[0].killed, true);
});

test("a late answer of a replaced helper does not count for the next paste", async () => {
  const { helper, processes } = setup({ timeoutMs: 20 });
  const first = helper.paste();
  processes[0].say("READY\r\n");
  assert.equal(await first, "unknown");

  const second = helper.paste();
  processes[0].say("PASTE_OK\r\n");
  processes[1].say("READY\r\nNOT_SENT 5\r\n");
  assert.equal(await second, "not-sent");
});
