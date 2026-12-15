import { useTranslation } from "react-i18next";
import { HotkeyInput } from "../ui/HotkeyInput";
import { ActivationModeSelector } from "../ui/ActivationModeSelector";
import type { useHotkeyRegistration } from "../../hooks/useHotkeyRegistration";
import { useSettings } from "../../hooks/useSettings";
import { getValidationMessage } from "../../utils/hotkeyValidator";
import { DEFAULT_HOTKEY, formatHotkeyLabel } from "../../utils/hotkeys";
import { SectionHeader, SettingsPanel, SettingsPanelRow } from "./SettingsLayout";

interface HotkeysSectionProps {
  registerHotkey: ReturnType<typeof useHotkeyRegistration>["registerHotkey"];
  isHotkeyRegistering: boolean;
}

export default function HotkeysSection({
  registerHotkey,
  isHotkeyRegistering,
}: HotkeysSectionProps) {
  const { t } = useTranslation();
  const { dictationKey, activationMode, setActivationMode } = useSettings();

  return (
    <div className="space-y-6">
      {/* Dictation Hotkey */}
      <div>
        <SectionHeader
          title={t("settingsPage.general.hotkey.title")}
          description={t("settingsPage.general.hotkey.description")}
        />
        <SettingsPanel>
          <SettingsPanelRow>
            <HotkeyInput
              value={dictationKey}
              onChange={async (newHotkey) => {
                await registerHotkey(newHotkey);
              }}
              disabled={isHotkeyRegistering}
              validate={getValidationMessage}
            />
            {dictationKey && dictationKey !== DEFAULT_HOTKEY && (
              <button
                onClick={() => registerHotkey(DEFAULT_HOTKEY)}
                disabled={isHotkeyRegistering}
                className="mt-2 text-xs text-muted-foreground/70 hover:text-foreground transition-colors disabled:opacity-50"
              >
                {t("settingsPage.general.hotkey.resetToDefault", {
                  hotkey: formatHotkeyLabel(DEFAULT_HOTKEY),
                })}
              </button>
            )}
          </SettingsPanelRow>

          <SettingsPanelRow>
            <p className="text-xs font-medium text-muted-foreground/80 mb-2">
              {t("settingsPage.general.hotkey.activationMode")}
            </p>
            <ActivationModeSelector value={activationMode} onChange={setActivationMode} />
          </SettingsPanelRow>
        </SettingsPanel>
      </div>
    </div>
  );
}
