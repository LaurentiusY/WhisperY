/** Also the default of the main process, see hotkeyManager.js */
export const DEFAULT_HOTKEY = "Control+Super";

const MODIFIER_LABELS: Record<string, string> = {
  CommandOrControl: "Ctrl",
  Command: "Cmd",
  Control: "Ctrl",
  Super: "Win",
  Meta: "Win",
};

const RIGHT_SIDE_LABELS: Record<string, string> = {
  RightOption: "Right Alt",
  RightAlt: "Right Alt",
  RightCommand: "Right Cmd",
  RightCmd: "Right Cmd",
  RightControl: "Right Ctrl",
  RightCtrl: "Right Ctrl",
  RightShift: "Right Shift",
  RightSuper: "Right Win",
  RightMeta: "Right Win",
  RightWin: "Right Win",
};

/** Formats an Electron accelerator for display, e.g. "Control+Super" as "Ctrl+Win" */
export function formatHotkeyLabel(hotkey?: string | null): string {
  const resolvedHotkey = hotkey?.trim() ? hotkey : DEFAULT_HOTKEY;
  if (RIGHT_SIDE_LABELS[resolvedHotkey]) return RIGHT_SIDE_LABELS[resolvedHotkey];
  if (!resolvedHotkey.includes("+")) return resolvedHotkey;
  return resolvedHotkey
    .split("+")
    .map((part) => MODIFIER_LABELS[part] ?? part)
    .join("+");
}
