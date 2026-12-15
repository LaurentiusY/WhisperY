const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getSuggestions,
  needsNativeListener,
  normalizeToAccelerator,
  usesNativeListener,
} = require("../../src/helpers/hotkeyFormat");

test("only modifiers on their own need the native listener in tap mode", () => {
  for (const hotkey of ["Control+Super", "Ctrl+Alt", "RightAlt", "RightControl"]) {
    assert.equal(usesNativeListener(hotkey), true, hotkey);
    assert.equal(needsNativeListener(hotkey, "tap"), true, hotkey);
  }
  for (const hotkey of ["F8", "Control+Shift+Space", "RightAlt+K", ""]) {
    assert.equal(usesNativeListener(hotkey), false, hotkey);
    assert.equal(needsNativeListener(hotkey, "tap"), false, hotkey);
  }
});

test("hold mode always needs the native listener, unless there is no hotkey", () => {
  assert.equal(needsNativeListener("F8", "push"), true);
  assert.equal(needsNativeListener("", "push"), false);
  assert.equal(needsNativeListener(null, "push"), false);
});

test("right-side modifiers become names that Electron accepts", () => {
  assert.equal(normalizeToAccelerator("RightAlt+K"), "Alt+K");
  assert.equal(normalizeToAccelerator("RightControl+RightShift+F9"), "Control+Shift+F9");
  assert.equal(normalizeToAccelerator("Control+Shift+Space"), "Control+Shift+Space");
});

test("suggestions fit the kind of hotkey and leave out the one that failed", () => {
  assert.deepEqual(getSuggestions("F8"), ["F9", "F10", "Pause"]);
  assert.deepEqual(getSuggestions("Control+Alt"), ["Control+Super", "Control+Shift+K"]);
});
