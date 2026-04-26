import React, { createContext, useContext, useEffect, useRef } from "react";
import { useSettingsStore, initializeSettings } from "../stores/settingsStore";
import logger from "../utils/logger";

export interface TranscriptionSettings {
  uiLanguage: string;
  preferredLanguage: string;
  cloudTranscriptionProvider: string;
  cloudTranscriptionModel: string;
  cloudTranscriptionBaseUrl?: string;
  customDictionary: string[];
  showTranscriptionPreview: boolean;
}

export interface HotkeySettings {
  dictationKey: string;
  activationMode: "tap" | "push";
}

export interface MicrophoneSettings {
  preferBuiltInMic: boolean;
  selectedMicDeviceId: string;
}

export interface ApiKeySettings {
  openaiApiKey: string;
  customTranscriptionApiKey: string;
}

export interface PrivacySettings {
  telemetryEnabled: boolean;
  audioRetentionDays: number;
  dataRetentionEnabled: boolean;
}

export interface ThemeSettings {
  theme: "light" | "dark" | "auto";
}

function useSettingsInternal() {
  const store = useSettingsStore();
  const { setCustomDictionary } = store;

  const hasInitialized = useRef(false);
  useEffect(() => {
    if (hasInitialized.current) return;
    hasInitialized.current = true;
    initializeSettings().catch((err) => {
      logger.warn(
        "Failed to initialize settings store",
        { error: (err as Error).message },
        "settings"
      );
    });
  }, []);

  // Listen for dictionary updates from main process (auto-learn corrections)
  useEffect(() => {
    if (typeof window === "undefined" || !window.electronAPI?.onDictionaryUpdated) return;
    const unsubscribe = window.electronAPI?.onDictionaryUpdated((words: string[]) => {
      if (Array.isArray(words)) {
        setCustomDictionary(words);
      }
    });
    return unsubscribe;
  }, [setCustomDictionary]);

  return {
    uiLanguage: store.uiLanguage,
    setUiLanguage: store.setUiLanguage,
    preferredLanguage: store.preferredLanguage,
    setPreferredLanguage: store.setPreferredLanguage,
    cloudTranscriptionProvider: store.cloudTranscriptionProvider,
    setCloudTranscriptionProvider: store.setCloudTranscriptionProvider,
    cloudTranscriptionModel: store.cloudTranscriptionModel,
    setCloudTranscriptionModel: store.setCloudTranscriptionModel,
    cloudTranscriptionBaseUrl: store.cloudTranscriptionBaseUrl,
    setCloudTranscriptionBaseUrl: store.setCloudTranscriptionBaseUrl,
    customDictionary: store.customDictionary,
    setCustomDictionary: store.setCustomDictionary,
    showTranscriptionPreview: store.showTranscriptionPreview,
    setShowTranscriptionPreview: store.setShowTranscriptionPreview,
    openaiApiKey: store.openaiApiKey,
    setOpenaiApiKey: store.setOpenaiApiKey,
    customTranscriptionApiKey: store.customTranscriptionApiKey,
    setCustomTranscriptionApiKey: store.setCustomTranscriptionApiKey,
    dictationKey: store.dictationKey,
    setDictationKey: store.setDictationKey,
    activationMode: store.activationMode,
    setActivationMode: store.setActivationMode,
    theme: store.theme,
    setTheme: store.setTheme,
    audioCuesEnabled: store.audioCuesEnabled,
    setAudioCuesEnabled: store.setAudioCuesEnabled,
    pauseMediaOnDictation: store.pauseMediaOnDictation,
    setPauseMediaOnDictation: store.setPauseMediaOnDictation,
    floatingIconAutoHide: store.floatingIconAutoHide,
    setFloatingIconAutoHide: store.setFloatingIconAutoHide,
    startMinimized: store.startMinimized,
    setStartMinimized: store.setStartMinimized,
    panelStartPosition: store.panelStartPosition,
    setPanelStartPosition: store.setPanelStartPosition,
    preferBuiltInMic: store.preferBuiltInMic,
    setPreferBuiltInMic: store.setPreferBuiltInMic,
    selectedMicDeviceId: store.selectedMicDeviceId,
    setSelectedMicDeviceId: store.setSelectedMicDeviceId,
    autoPasteEnabled: store.autoPasteEnabled,
    setAutoPasteEnabled: store.setAutoPasteEnabled,
    keepTranscriptionInClipboard: store.keepTranscriptionInClipboard,
    setKeepTranscriptionInClipboard: store.setKeepTranscriptionInClipboard,
    telemetryEnabled: store.telemetryEnabled,
    setTelemetryEnabled: store.setTelemetryEnabled,
    audioRetentionDays: store.audioRetentionDays,
    setAudioRetentionDays: store.setAudioRetentionDays,
    dataRetentionEnabled: store.dataRetentionEnabled,
    setDataRetentionEnabled: store.setDataRetentionEnabled,
    historyDisplayLimit: store.historyDisplayLimit,
    setHistoryDisplayLimit: store.setHistoryDisplayLimit,
    updateTranscriptionSettings: store.updateTranscriptionSettings,
    updateApiKeys: store.updateApiKeys,
  };
}

export type SettingsValue = ReturnType<typeof useSettingsInternal>;

const SettingsContext = createContext<SettingsValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const value = useSettingsInternal();
  return React.createElement(SettingsContext.Provider, { value }, children);
}

export function useSettings(): SettingsValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error("useSettings must be used within a SettingsProvider");
  }
  return ctx;
}
