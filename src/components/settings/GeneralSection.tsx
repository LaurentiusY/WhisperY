import { useTranslation } from "react-i18next";
import { Sun, Moon, Monitor } from "lucide-react";
import MicrophoneSettings from "../ui/MicrophoneSettings";
import LanguageSelector, { type LanguageOption } from "../ui/LanguageSelector";
import { SettingsRow } from "../ui/SettingsSection";
import { Toggle } from "../ui/toggle";
import { useSettings } from "../../hooks/useSettings";
import { useTheme } from "../../hooks/useTheme";
import { SectionHeader, SettingsPanel, SettingsPanelRow } from "./SettingsLayout";
import type { useAutoStart } from "./useAutoStart";

const UI_LANGUAGE_OPTIONS: LanguageOption[] = [
  { value: "en", label: "English", flag: "🇺🇸" },
  { value: "es", label: "Español", flag: "🇪🇸" },
  { value: "fr", label: "Français", flag: "🇫🇷" },
  { value: "de", label: "Deutsch", flag: "🇩🇪" },
  { value: "pt", label: "Português", flag: "🇵🇹" },
  { value: "it", label: "Italiano", flag: "🇮🇹" },
  { value: "ru", label: "Русский", flag: "🇷🇺" },
  { value: "ja", label: "日本語", flag: "🇯🇵" },
  { value: "zh-CN", label: "简体中文", flag: "🇨🇳" },
  { value: "zh-TW", label: "繁體中文", flag: "🇹🇼" },
];

interface GeneralSectionProps {
  autoStart: ReturnType<typeof useAutoStart>;
}

export default function GeneralSection({ autoStart }: GeneralSectionProps) {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { autoStartEnabled, autoStartLoading, handleAutoStartChange } = autoStart;
  const {
    uiLanguage,
    setUiLanguage,
    preferredLanguage,
    updateTranscriptionSettings,
    preferBuiltInMic,
    selectedMicDeviceId,
    setPreferBuiltInMic,
    setSelectedMicDeviceId,
    audioCuesEnabled,
    setAudioCuesEnabled,
    pauseMediaOnDictation,
    setPauseMediaOnDictation,
    autoPasteEnabled,
    setAutoPasteEnabled,
    keepTranscriptionInClipboard,
    setKeepTranscriptionInClipboard,
    floatingIconAutoHide,
    setFloatingIconAutoHide,
    startMinimized,
    setStartMinimized,
    panelStartPosition,
    setPanelStartPosition,
    historyDisplayLimit,
    setHistoryDisplayLimit,
  } = useSettings();

  return (
    <div className="space-y-6">
      {/* Appearance */}
      <div>
        <SectionHeader
          title={t("settingsPage.general.appearance.title")}
          description={t("settingsPage.general.appearance.description")}
        />
        <SettingsPanel>
          <SettingsPanelRow>
            <SettingsRow
              label={t("settingsPage.general.appearance.theme")}
              description={t("settingsPage.general.appearance.themeDescription")}
            >
              <div className="inline-flex items-center gap-px p-0.5 bg-muted/60 dark:bg-surface-2 rounded-md">
                {(
                  [
                    {
                      value: "light",
                      icon: Sun,
                      label: t("settingsPage.general.appearance.light"),
                    },
                    {
                      value: "dark",
                      icon: Moon,
                      label: t("settingsPage.general.appearance.dark"),
                    },
                    {
                      value: "auto",
                      icon: Monitor,
                      label: t("settingsPage.general.appearance.auto"),
                    },
                  ] as const
                ).map((option) => {
                  const Icon = option.icon;
                  const isSelected = theme === option.value;
                  return (
                    <button
                      key={option.value}
                      onClick={() => setTheme(option.value)}
                      className={`
                        flex items-center gap-1 px-2.5 py-1 rounded-[5px] text-xs font-medium
                        transition-colors duration-100
                        ${
                          isSelected
                            ? "bg-background dark:bg-surface-raised text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        }
                      `}
                    >
                      <Icon className={`w-3 h-3 ${isSelected ? "text-primary" : ""}`} />
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </SettingsRow>
          </SettingsPanelRow>
        </SettingsPanel>
      </div>

      {/* Sound Effects */}
      <div>
        <SectionHeader title={t("settingsPage.general.soundEffects.title")} />
        <SettingsPanel>
          <SettingsPanelRow>
            <SettingsRow
              label={t("settingsPage.general.soundEffects.dictationSounds")}
              description={t("settingsPage.general.soundEffects.dictationSoundsDescription")}
            >
              <Toggle checked={audioCuesEnabled} onChange={setAudioCuesEnabled} />
            </SettingsRow>
          </SettingsPanelRow>
          <SettingsPanelRow>
            <SettingsRow
              label={t("settingsPage.general.soundEffects.pauseMedia")}
              description={t("settingsPage.general.soundEffects.pauseMediaDescription")}
            >
              <Toggle checked={pauseMediaOnDictation} onChange={setPauseMediaOnDictation} />
            </SettingsRow>
          </SettingsPanelRow>
        </SettingsPanel>
      </div>

      {/* Clipboard */}
      <div>
        <SectionHeader title={t("settingsPage.general.clipboard.title")} />
        <SettingsPanel>
          <SettingsPanelRow>
            <SettingsRow
              label={t("settingsPage.general.clipboard.autoPaste")}
              description={t("settingsPage.general.clipboard.autoPasteDescription")}
            >
              <Toggle checked={autoPasteEnabled} onChange={setAutoPasteEnabled} />
            </SettingsRow>
          </SettingsPanelRow>
          <SettingsPanelRow>
            <SettingsRow
              label={t("settingsPage.general.clipboard.keepInClipboard")}
              description={t("settingsPage.general.clipboard.keepInClipboardDescription")}
            >
              <Toggle
                checked={keepTranscriptionInClipboard}
                onChange={setKeepTranscriptionInClipboard}
              />
            </SettingsRow>
          </SettingsPanelRow>
        </SettingsPanel>
      </div>

      {/* Floating Icon */}
      <div>
        <SectionHeader
          title={t("settingsPage.general.floatingIcon.title")}
          description={t("settingsPage.general.floatingIcon.description")}
        />
        <SettingsPanel>
          <SettingsPanelRow>
            <SettingsRow
              label={t("settingsPage.general.floatingIcon.autoHide")}
              description={t("settingsPage.general.floatingIcon.autoHideDescription")}
            >
              <Toggle checked={floatingIconAutoHide} onChange={setFloatingIconAutoHide} />
            </SettingsRow>
          </SettingsPanelRow>
          <SettingsPanelRow>
            <SettingsRow
              label={t("settingsPage.general.floatingIcon.startPosition")}
              description={t("settingsPage.general.floatingIcon.startPositionDescription")}
            >
              <select
                value={panelStartPosition}
                onChange={(e) =>
                  setPanelStartPosition(e.target.value as "bottom-right" | "center" | "bottom-left")
                }
                className="h-7 rounded border border-border/70 bg-surface-1/80 px-2.5 text-xs font-medium text-foreground shadow-sm backdrop-blur-sm hover:border-border-hover hover:bg-surface-2/70 focus:outline-none focus:ring-2 focus:ring-ring/30 focus:ring-offset-1 transition-colors duration-200"
              >
                <option value="bottom-right">
                  {t("settingsPage.general.floatingIcon.bottomRight")}
                </option>
                <option value="center">{t("settingsPage.general.floatingIcon.center")}</option>
                <option value="bottom-left">
                  {t("settingsPage.general.floatingIcon.bottomLeft")}
                </option>
              </select>
            </SettingsRow>
          </SettingsPanelRow>
        </SettingsPanel>
      </div>

      {/* Language */}
      <div>
        <SectionHeader
          title={t("settings.language.sectionTitle")}
          description={t("settings.language.sectionDescription")}
        />
        <SettingsPanel>
          <SettingsPanelRow>
            <SettingsRow
              label={t("settings.language.uiLabel")}
              description={t("settings.language.uiDescription")}
            >
              <LanguageSelector
                value={uiLanguage}
                onChange={setUiLanguage}
                options={UI_LANGUAGE_OPTIONS}
                className="min-w-32"
              />
            </SettingsRow>
          </SettingsPanelRow>
          <SettingsPanelRow>
            <SettingsRow
              label={t("settings.language.transcriptionLabel")}
              description={t("settings.language.transcriptionDescription")}
            >
              <LanguageSelector
                value={preferredLanguage}
                onChange={(value) => updateTranscriptionSettings({ preferredLanguage: value })}
              />
            </SettingsRow>
          </SettingsPanelRow>
        </SettingsPanel>
      </div>

      {/* Startup */}
      <div>
        <SectionHeader
          title={t("settingsPage.general.startup.title")}
          description={t("settingsPage.general.startup.description")}
        />
        <SettingsPanel>
          <SettingsPanelRow>
            <SettingsRow
              label={t("settingsPage.general.startup.launchAtLogin")}
              description={t("settingsPage.general.startup.launchAtLoginDescription")}
            >
              <Toggle
                checked={autoStartEnabled}
                onChange={(checked: boolean) => handleAutoStartChange(checked)}
                disabled={autoStartLoading}
              />
            </SettingsRow>
          </SettingsPanelRow>
          <SettingsPanelRow>
            <SettingsRow
              label={t("settingsPage.general.startup.startMinimized")}
              description={t("settingsPage.general.startup.startMinimizedDescription")}
            >
              <Toggle checked={startMinimized} onChange={setStartMinimized} />
            </SettingsRow>
          </SettingsPanelRow>
        </SettingsPanel>
      </div>

      {/* Microphone */}
      <div>
        <SectionHeader
          title={t("settingsPage.general.microphone.title")}
          description={t("settingsPage.general.microphone.description")}
        />
        <SettingsPanel>
          <SettingsPanelRow>
            <MicrophoneSettings
              preferBuiltInMic={preferBuiltInMic}
              selectedMicDeviceId={selectedMicDeviceId}
              onPreferBuiltInChange={setPreferBuiltInMic}
              onDeviceSelect={setSelectedMicDeviceId}
            />
          </SettingsPanelRow>
        </SettingsPanel>
      </div>

      {/* History Limit */}
      <div>
        <SectionHeader
          title={t("settingsPage.general.historyLimit.title")}
          description={t("settingsPage.general.historyLimit.description")}
        />
        <SettingsPanel>
          <SettingsPanelRow>
            <SettingsRow label={t("settingsPage.general.historyLimit.label")}>
              <input
                type="number"
                min={1}
                max={500}
                value={historyDisplayLimit}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  if (!isNaN(v) && v >= 1) {
                    setHistoryDisplayLimit(v);
                    window.electronAPI?.pruneTranscriptions?.(v).catch(() => {});
                  }
                }}
                className="h-7 w-20 rounded border border-border/70 bg-surface-1/80 px-2.5 text-xs font-medium text-foreground shadow-sm backdrop-blur-sm hover:border-border-hover focus:outline-none focus:ring-2 focus:ring-ring/30 focus:ring-offset-1 transition-colors duration-200"
              />
            </SettingsRow>
          </SettingsPanelRow>
        </SettingsPanel>
      </div>
    </div>
  );
}
