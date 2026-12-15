import { useEffect, useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "./ui/input";
import { ProviderTabs } from "./ui/ProviderTabs";
import ModelCardList from "./ui/ModelCardList";
import ApiKeyInput from "./ui/ApiKeyInput";
import { ConfirmDialog } from "./ui/dialog";
import { useDialogs } from "../hooks/useDialogs";
import { getProviderIcon, isMonochromeProvider } from "../utils/providerIcons";
import { API_ENDPOINTS, normalizeBaseUrl } from "../config/constants";
import { createExternalLinkHandler } from "../utils/externalLinks";
import { isValidCustomEndpoint } from "../utils/transcriptionEndpoint";

interface TranscriptionModelData {
  id: string;
  name: string;
  description?: string;
  descriptionKey?: string;
}

interface TranscriptionProviderData {
  id: string;
  name: string;
  baseUrl: string;
  models: TranscriptionModelData[];
}

const ALL_TRANSCRIPTION_PROVIDERS: TranscriptionProviderData[] = [
  {
    id: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    models: [
      { id: "whisper-1", name: "Whisper", descriptionKey: "transcription.models.whisper1" },
      { id: "gpt-4o-mini-transcribe", name: "GPT-4o Mini Transcribe", descriptionKey: "transcription.models.gpt4oMiniTranscribe" },
      { id: "gpt-4o-transcribe", name: "GPT-4o Transcribe", descriptionKey: "transcription.models.gpt4oTranscribe" },
    ],
  },
  {
    id: "custom",
    name: "Custom (OpenAI-compatible)",
    baseUrl: "",
    models: [],
  },
];

function getTranscriptionProviders(): TranscriptionProviderData[] {
  return ALL_TRANSCRIPTION_PROVIDERS;
}

function getStreamingTranscriptionProviders(): TranscriptionProviderData[] {
  return ALL_TRANSCRIPTION_PROVIDERS;
}

interface TranscriptionModelPickerProps {
  selectedCloudProvider: string;
  onCloudProviderSelect: (providerId: string) => void;
  selectedCloudModel: string;
  onCloudModelSelect: (modelId: string) => void;
  openaiApiKey: string;
  setOpenaiApiKey: (key: string) => void;
  customTranscriptionApiKey?: string;
  setCustomTranscriptionApiKey?: (key: string) => void;
  cloudTranscriptionBaseUrl?: string;
  setCloudTranscriptionBaseUrl?: (url: string) => void;
  className?: string;
  variant?: "onboarding" | "settings";
  streamingOnly?: boolean;
}

// Only openai and custom are supported
const CLOUD_PROVIDER_TABS = [
  { id: "openai", name: "OpenAI" },
  { id: "custom", name: "Custom" },
];

const VALID_CLOUD_PROVIDER_IDS = CLOUD_PROVIDER_TABS.map((p) => p.id);

export default function TranscriptionModelPicker({
  selectedCloudProvider,
  onCloudProviderSelect,
  selectedCloudModel,
  onCloudModelSelect,
  openaiApiKey,
  setOpenaiApiKey,
  customTranscriptionApiKey = "",
  setCustomTranscriptionApiKey,
  cloudTranscriptionBaseUrl = "",
  setCloudTranscriptionBaseUrl,
  className = "",
  variant = "settings",
  streamingOnly = false,
}: TranscriptionModelPickerProps) {
  const { t } = useTranslation();
  const ensureValidCloudSelectionRef = useRef<(() => void) | null>(null);

  const [isEditingUrl, setIsEditingUrl] = useState(false);
  const showUrlError = !isEditingUrl && !isValidCustomEndpoint(cloudTranscriptionBaseUrl);

  const { confirmDialog, hideConfirmDialog } = useDialogs();
  const cloudProviders = useMemo(
    () => (streamingOnly ? getStreamingTranscriptionProviders() : getTranscriptionProviders()),
    [streamingOnly]
  );

  // Filter to only openai and custom
  const cloudProviderTabs = useMemo(() => {
    return CLOUD_PROVIDER_TABS.map((provider) =>
      provider.id === "custom" ? { ...provider, name: t("transcription.customProvider") } : provider
    );
  }, [t]);

  const ensureValidCloudSelection = useCallback(() => {
    const isValidProvider = VALID_CLOUD_PROVIDER_IDS.includes(selectedCloudProvider);

    if (!isValidProvider) {
      const knownProviderUrls = cloudProviders.map((p) => p.baseUrl);
      const hasCustomUrl =
        cloudTranscriptionBaseUrl &&
        cloudTranscriptionBaseUrl.trim() !== "" &&
        cloudTranscriptionBaseUrl !== API_ENDPOINTS.TRANSCRIPTION_BASE &&
        !knownProviderUrls.includes(cloudTranscriptionBaseUrl);

      if (hasCustomUrl) {
        onCloudProviderSelect("custom");
      } else {
        onCloudProviderSelect("openai");
        const openaiProvider = cloudProviders.find((p) => p.id === "openai");
        if (openaiProvider?.models?.length) {
          onCloudModelSelect(openaiProvider.models[0].id);
        }
      }
    } else if (selectedCloudProvider !== "custom" && !selectedCloudModel) {
      const provider = cloudProviders.find((p) => p.id === selectedCloudProvider);
      if (provider?.models?.length) {
        onCloudModelSelect(provider.models[0].id);
      }
    }
  }, [
    cloudProviders,
    cloudTranscriptionBaseUrl,
    selectedCloudProvider,
    selectedCloudModel,
    onCloudProviderSelect,
    onCloudModelSelect,
  ]);

  useEffect(() => {
    ensureValidCloudSelectionRef.current = ensureValidCloudSelection;
  }, [ensureValidCloudSelection]);

  useEffect(() => {
    ensureValidCloudSelectionRef.current?.();
  }, []);

  const handleCloudProviderChange = useCallback(
    (providerId: string) => {
      onCloudProviderSelect(providerId);

      if (providerId === "custom") {
        onCloudModelSelect("whisper-1");
        return;
      }

      const provider = cloudProviders.find((p) => p.id === providerId);
      if (provider) {
        setCloudTranscriptionBaseUrl?.(provider.baseUrl);
        if (provider.models?.length) {
          onCloudModelSelect(provider.models[0].id);
        }
      }
    },
    [cloudProviders, onCloudProviderSelect, onCloudModelSelect, setCloudTranscriptionBaseUrl]
  );

  const handleBaseUrlBlur = useCallback(() => {
    setIsEditingUrl(false);
    if (!setCloudTranscriptionBaseUrl || selectedCloudProvider !== "custom") return;

    const trimmed = (cloudTranscriptionBaseUrl || "").trim();
    if (!trimmed) return;

    const normalized = normalizeBaseUrl(trimmed);

    if (normalized && normalized !== cloudTranscriptionBaseUrl) {
      setCloudTranscriptionBaseUrl(normalized);
    }
    if (normalized) {
      for (const provider of cloudProviders) {
        const providerNormalized = normalizeBaseUrl(provider.baseUrl);
        if (normalized === providerNormalized) {
          onCloudProviderSelect(provider.id);
          onCloudModelSelect("whisper-1");
          break;
        }
      }
    }
  }, [
    cloudTranscriptionBaseUrl,
    selectedCloudProvider,
    setCloudTranscriptionBaseUrl,
    onCloudProviderSelect,
    onCloudModelSelect,
    cloudProviders,
  ]);

  const currentCloudProvider = useMemo<TranscriptionProviderData | undefined>(
    () => cloudProviders.find((p) => p.id === selectedCloudProvider),
    [cloudProviders, selectedCloudProvider]
  );

  const cloudModelOptions = useMemo(() => {
    if (!currentCloudProvider) return [];
    return currentCloudProvider.models.map((m) => ({
      value: m.id,
      label: m.name,
      description: m.descriptionKey
        ? t(m.descriptionKey, { defaultValue: m.description })
        : m.description,
      icon: getProviderIcon(selectedCloudProvider),
      invertInDark: isMonochromeProvider(selectedCloudProvider),
    }));
  }, [currentCloudProvider, selectedCloudProvider, t]);

  return (
    <div className={`space-y-2 ${className}`}>
      <ProviderTabs
        providers={cloudProviderTabs}
        selectedId={selectedCloudProvider}
        onSelect={handleCloudProviderChange}
        colorScheme="purple"
        scrollable
      />

      <div>
        {selectedCloudProvider === "custom" ? (
          <div className="space-y-2">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-foreground">
                {t("transcription.endpointUrl")}
              </label>
              <Input
                value={cloudTranscriptionBaseUrl}
                onChange={(e) => setCloudTranscriptionBaseUrl?.(e.target.value)}
                onFocus={() => setIsEditingUrl(true)}
                onBlur={handleBaseUrlBlur}
                placeholder="https://your-api.example.com/v1"
                className="h-8 text-sm"
                aria-invalid={showUrlError}
              />
              {showUrlError && (
                <p role="alert" className="text-xs text-destructive">
                  {t("transcription.endpointUrlInvalid")}
                </p>
              )}
            </div>

            <ApiKeyInput
              apiKey={customTranscriptionApiKey}
              setApiKey={setCustomTranscriptionApiKey || (() => {})}
              label={t("transcription.apiKeyOptional")}
              helpText=""
            />

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-foreground">
                {t("common.model")}
              </label>
              <Input
                value={selectedCloudModel}
                onChange={(e) => onCloudModelSelect(e.target.value)}
                placeholder="whisper-1"
                className="h-8 text-sm"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-foreground">
                  {t("common.apiKey")}
                </label>
                <button
                  type="button"
                  onClick={createExternalLinkHandler("https://platform.openai.com/api-keys")}
                  className="text-xs text-primary/70 hover:text-primary transition-colors cursor-pointer"
                >
                  {t("transcription.getKey")}
                </button>
              </div>
              <ApiKeyInput
                apiKey={openaiApiKey}
                setApiKey={setOpenaiApiKey}
                label=""
                helpText=""
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">{t("common.model")}</label>
              <ModelCardList
                models={cloudModelOptions}
                selectedModel={selectedCloudModel}
                onModelSelect={onCloudModelSelect}
                colorScheme="purple"
              />
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmDialog.open}
        onOpenChange={(open) => !open && hideConfirmDialog()}
        title={confirmDialog.title}
        description={confirmDialog.description}
        confirmText={confirmDialog.confirmText}
        cancelText={confirmDialog.cancelText}
        onConfirm={confirmDialog.onConfirm}
        variant={confirmDialog.variant}
      />
    </div>
  );
}
