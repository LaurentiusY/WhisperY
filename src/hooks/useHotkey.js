import { useSettingsStore } from "../stores/settingsStore";
import { DEFAULT_HOTKEY } from "../utils/hotkeys";

export const useHotkey = () => {
  const hotkey = useSettingsStore((s) => s.dictationKey) || DEFAULT_HOTKEY;
  const setHotkey = useSettingsStore((s) => s.setDictationKey);

  return {
    hotkey,
    setHotkey,
  };
};
