const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const Module = require("node:module");

class FakeProcess extends EventEmitter {
  constructor() {
    super();
    this.killed = false;
    this.stdout = Object.assign(new EventEmitter(), { setEncoding() {} });
    this.stderr = Object.assign(new EventEmitter(), { setEncoding() {} });
  }
  kill() {
    this.killed = true;
  }
  say(...lines) {
    this.stdout.emit("data", lines.map((line) => `${line}\r\n`).join(""));
  }
}

const processes = [];
const STUBS = {
  child_process: {
    spawn: () => {
      processes.push(new FakeProcess());
      return processes.at(-1);
    },
  },
  "./debugLogger": { debug() {}, warn() {}, error() {} },
  "./nativeHelper": { resolveNativeHelper: () => "listener.exe" },
};
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  return STUBS[request] ?? originalLoad.call(this, request, ...rest);
};
const WindowsKeyManager = require("../../src/helpers/windowsKeyManager");
Module._load = originalLoad;

function startListener() {
  processes.length = 0;
  const manager = new WindowsKeyManager();
  const events = [];
  for (const name of ["key-down", "key-up", "error"]) {
    manager.on(name, () => events.push(name));
  }
  manager.start("F8");
  processes[0].say("READY");
  return { manager, events };
}

test("a normal press reports one key-down and one key-up", () => {
  const { manager, events } = startListener();

  processes[0].say("KEY_DOWN", "KEY_UP");
  manager.stop();

  assert.deepEqual(events, ["key-down", "key-up"]);
});

test("stopping the listener while the key is held releases the key", () => {
  const { manager, events } = startListener();

  processes[0].say("KEY_DOWN");
  manager.stop();

  assert.deepEqual(events, ["key-down", "key-up"]);
});

test("a crash of the listener while the key is held releases the key", () => {
  const { events } = startListener();

  processes[0].say("KEY_DOWN");
  processes[0].emit("exit", 1, null);

  assert.deepEqual(events, ["key-down", "key-up", "error"]);
});

test("the exit of a stopped listener does not stop its successor", () => {
  const { manager, events } = startListener();

  manager.stop();
  manager.start("F9");
  processes[0].emit("exit", null, "SIGTERM");
  processes[1].say("READY", "KEY_DOWN");

  assert.equal(processes[0].killed, true);
  assert.equal(processes[1].killed, false);
  assert.deepEqual(events, ["key-down"]);
});

test("late output of a stopped listener is ignored", () => {
  const { manager, events } = startListener();

  manager.stop();
  processes[0].say("KEY_DOWN");

  assert.deepEqual(events, []);
});
