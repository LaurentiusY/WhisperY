const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const originalLoad = Module._load;
Module._load = function (request, parent, ...rest) {
  // Only windowManager.js itself is under test
  if (parent?.filename?.endsWith("windowManager.js")) return class {};
  return originalLoad.call(this, request, parent, ...rest);
};
const WindowManager = require("../../src/helpers/windowManager");
Module._load = originalLoad;

function createManager() {
  const sent = [];
  let isListening = false;
  const manager = Object.assign(Object.create(WindowManager.prototype), {
    hotkeyManager: {
      setListeningMode: (enabled) => (isListening = enabled),
      isInListeningMode: () => isListening,
    },
    mainWindow: {
      isDestroyed: () => false,
      isVisible: () => true,
      isMinimized: () => false,
      webContents: { send: (channel) => sent.push(channel) },
    },
  });
  return { manager, sent };
}

test("a held recording is stopped although a new hotkey is being captured", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { manager, sent } = createManager();

  manager.startWindowsPushToTalk();
  t.mock.timers.tick(200);
  manager.setHotkeyListeningMode(true);
  manager.handleWindowsPushKeyUp();

  assert.deepEqual(sent, ["start-dictation", "stop-dictation"]);
});

test("no recording starts while a new hotkey is being captured", () => {
  const { manager, sent } = createManager();

  manager.setHotkeyListeningMode(true);
  manager.sendStartDictation();
  manager.sendToggleDictation();

  assert.deepEqual(sent, []);
});
