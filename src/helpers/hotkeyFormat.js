// Default hotkey for dictation if no saved value exists
const DEFAULT_HOTKEY = "Control+Super";

// Right-side single modifiers are handled by native listeners, not globalShortcut
const RIGHT_SIDE_MODIFIER_PATTERN =
  /^Right(Control|Ctrl|Alt|Option|Shift|Command|Cmd|Super|Meta|Win)$/i;

function isRightSideModifier(hotkey) {
  return RIGHT_SIDE_MODIFIER_PATTERN.test(hotkey);
}

// Modifier-only combos (e.g. "Control+Super") bypass globalShortcut on Windows
// and use the native low-level keyboard hook instead.
const MODIFIER_NAMES = new Set([
  "control",
  "ctrl",
  "alt",
  "option",
  "shift",
  "super",
  "meta",
  "win",
  "command",
  "cmd",
  "commandorcontrol",
  "cmdorctrl",
]);

function isModifierOnlyHotkey(hotkey) {
  if (!hotkey || !hotkey.includes("+")) return false;
  return hotkey.split("+").every((part) => MODIFIER_NAMES.has(part.toLowerCase()));
}

function usesNativeListener(hotkey) {
  return isRightSideModifier(hotkey) || isModifierOnlyHotkey(hotkey);
}

/** Electron's globalShortcut cannot detect key-up and cannot register these hotkeys */
function needsNativeListener(hotkey, activationMode) {
  return Boolean(hotkey) && (activationMode === "push" || usesNativeListener(hotkey));
}

function normalizeToAccelerator(hotkey) {
  return hotkey
    .replace(/\bRight(Command|Cmd)\b/g, "Command")
    .replace(/\bRight(Control|Ctrl)\b/g, "Control")
    .replace(/\bRight(Alt|Option)\b/g, "Alt")
    .replace(/\bRightShift\b/g, "Shift");
}

// Suggested alternative hotkeys when registration fails
const MAX_SUGGESTIONS = 3;
const SUGGESTED_HOTKEYS = {
  single: ["F8", "F9", "F10", "Pause", "ScrollLock"],
  compound: ["Control+Super", "Control+Alt", "Control+Shift+K"],
};

function getSuggestions(failedHotkey) {
  const candidates = SUGGESTED_HOTKEYS[failedHotkey.includes("+") ? "compound" : "single"];
  return candidates.filter((hotkey) => hotkey !== failedHotkey).slice(0, MAX_SUGGESTIONS);
}

module.exports = {
  DEFAULT_HOTKEY,
  getSuggestions,
  needsNativeListener,
  normalizeToAccelerator,
  usesNativeListener,
};
