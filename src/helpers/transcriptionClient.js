import logger from "../utils/logger";
import { redactApiKeys } from "../utils/redactApiKeys";
import { getTranscriptionEndpoint } from "../utils/transcriptionEndpoint";
import { buildTranscriptionForm, getRequestCredentials } from "../utils/transcriptionRequest";
import { startTranscriptionDeadline } from "./transcriptionDeadline";
import { getSettings } from "../stores/settingsStore";

const PLACEHOLDER_KEYS = {
  openai: "your_openai_api_key_here",
};

const isValidApiKey = (key) => {
  if (!key || key.trim() === "") return false;
  return key !== PLACEHOLDER_KEYS.openai;
};

/** Sends recordings to the transcription server that is chosen in the settings. */
class TranscriptionClient {
  constructor() {
    this.cachedApiKey = null;
    this.cachedApiKeyProvider = null;
    this._onApiKeyChanged = () => {
      this.cachedApiKey = null;
      this.cachedApiKeyProvider = null;
    };
    window.addEventListener("api-key-changed", this._onApiKeyChanged);
  }

  async getAPIKey() {
    const s = getSettings();
    const provider = s.cloudTranscriptionProvider || "openai";

    // Check cache (invalidate if provider changed)
    if (this.cachedApiKey !== null && this.cachedApiKeyProvider === provider) {
      return this.cachedApiKey;
    }

    let apiKey = null;

    if (provider === "custom") {
      // Prefer store value (user-entered via UI) over main process (.env)
      apiKey = s.customTranscriptionApiKey || "";
      if (!apiKey.trim()) {
        try {
          apiKey = await window.electronAPI?.getCustomTranscriptionKey?.();
        } catch (err) {
          logger.debug(
            "Failed to get custom transcription key via IPC",
            { error: err?.message },
            "transcription"
          );
        }
      }
      apiKey = apiKey?.trim() || "";

      logger.debug(
        "Custom STT API key retrieval",
        {
          provider,
          hasKey: !!apiKey,
        },
        "transcription"
      );

      // For custom, we allow null/empty - the endpoint may not require auth
      if (!apiKey) {
        apiKey = null;
      }
    } else {
      // Default to OpenAI
      // Prefer store value (user-entered via UI) over main process (.env)
      // to avoid stale keys in process.env after auth mode transitions
      apiKey = s.openaiApiKey;
      if (!isValidApiKey(apiKey)) {
        apiKey = await window.electronAPI?.getOpenAIKey();
      }
      if (!isValidApiKey(apiKey)) {
        const err = new Error(
          "OpenAI API key not found. Please set your API key in the .env file or Control Panel."
        );
        err.code = "API_KEY_MISSING";
        throw err;
      }
    }

    this.cachedApiKey = apiKey;
    this.cachedApiKeyProvider = provider;
    return apiKey;
  }

  async transcribe(audioBlob, metadata = {}) {
    const timings = {};
    const apiSettings = getSettings();
    const durationSeconds = metadata.durationSeconds ?? null;
    const deadline = startTranscriptionDeadline({ durationSeconds, signal: metadata.signal });

    try {
      const model = this.getTranscriptionModel();
      const provider = apiSettings.cloudTranscriptionProvider || "openai";

      logger.debug(
        "Transcription request starting",
        {
          provider,
          model,
          blobSize: audioBlob.size,
          blobType: audioBlob.type,
          durationSeconds,
          language: apiSettings.preferredLanguage,
        },
        "transcription"
      );

      const apiKey = await this.getAPIKey();
      const formData = buildTranscriptionForm({
        audio: audioBlob,
        model,
        preferredLanguage: apiSettings.preferredLanguage,
        dictionary: apiSettings.customDictionary,
      });

      const endpoint = this.getTranscriptionEndpoint();
      const isCustomEndpoint = provider === "custom" || !endpoint.includes("api.openai.com");

      const apiCallStart = performance.now();

      logger.debug(
        "Making transcription API request",
        {
          endpoint,
          model,
          provider,
          isCustomEndpoint,
          hasApiKey: !!apiKey,
        },
        "transcription"
      );

      // Build headers - only include Authorization if we have an API key
      const headers = {};
      if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      }

      logger.debug(
        "STT request details",
        {
          endpoint,
          method: "POST",
          hasAuthHeader: !!apiKey,
          formDataFields: [...new Set(formData.keys())],
        },
        "transcription"
      );

      const response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: formData,
        credentials: getRequestCredentials(window.location.protocol),
        signal: deadline.signal,
      });

      const responseContentType = response.headers.get("content-type") || "";

      logger.debug(
        "Transcription API response received",
        {
          status: response.status,
          statusText: response.statusText,
          contentType: responseContentType,
          ok: response.ok,
        },
        "transcription"
      );

      if (!response.ok) {
        const errorText = redactApiKeys(await response.text(), apiKey);
        logger.error(
          "Transcription API error response",
          {
            status: response.status,
            errorText,
          },
          "transcription"
        );
        const err = new Error(`API Error: ${response.status} ${errorText}`);
        if (response.status === 401) err.code = "INVALID_KEY";
        else if (response.status === 429) err.code = "LIMIT_REACHED";
        else if (response.status >= 500) err.code = "SERVER_ERROR";
        throw err;
      }

      const responseText = await response.text();
      let result;
      try {
        result = JSON.parse(responseText);
      } catch (parseError) {
        // The parser's message quotes the response, which may contain the spoken text
        logger.error(
          "Failed to parse JSON response",
          { contentType: responseContentType, length: responseText.length },
          "transcription"
        );
        throw new Error("Failed to parse API response: not valid JSON", { cause: parseError });
      }

      logger.debug(
        "Parsed transcription result",
        {
          hasText: !!result.text,
          textLength: result.text?.length,
          resultKeys: Object.keys(result),
        },
        "transcription"
      );

      // Check for text - handle both empty string and missing field
      if (result.text && result.text.trim().length > 0) {
        timings.transcriptionProcessingDurationMs = Math.round(performance.now() - apiCallStart);
        const rawText = result.text;
        const text = result.text.trim();
        const source = "openai";
        logger.debug(
          "Transcription successful",
          {
            textLength: text.length,
            source,
            transcriptionProcessingDurationMs: timings.transcriptionProcessingDurationMs,
          },
          "transcription"
        );
        return { success: true, text, rawText, source, timings };
      } else {
        // Log at info level so it shows without debug mode
        logger.info(
          "Transcription returned empty - check audio input",
          {
            model,
            provider,
            endpoint,
            blobSize: audioBlob.size,
            blobType: audioBlob.type,
            resultKeys: Object.keys(result),
          },
          "transcription"
        );
        logger.error(
          "No text in transcription result",
          { resultKeys: Object.keys(result) },
          "transcription"
        );
        throw new Error(
          "No text transcribed - audio may be too short, silent, or in an unsupported format"
        );
      }
    } catch (error) {
      // Surface the cancel/timeout reason rather than the browser's generic AbortError
      throw deadline.signal.aborted ? deadline.signal.reason : error;
    } finally {
      deadline.clear();
    }
  }

  getTranscriptionModel() {
    try {
      const s = getSettings();
      const provider = s.cloudTranscriptionProvider || "openai";
      const trimmedModel = (s.cloudTranscriptionModel || "").trim();

      if (provider === "custom") {
        return trimmedModel || "whisper-1";
      }

      return trimmedModel || "whisper-1";
    } catch (error) {
      return "whisper-1";
    }
  }

  getTranscriptionEndpoint() {
    const { cloudTranscriptionProvider, cloudTranscriptionBaseUrl } = getSettings();
    return getTranscriptionEndpoint(cloudTranscriptionProvider, cloudTranscriptionBaseUrl);
  }

  /** Opens the connection while the user is still speaking. Sends no request and no key. */
  preconnect() {
    try {
      const { origin } = new URL(this.getTranscriptionEndpoint());
      window.electronAPI?.preconnectTranscriptionServer?.(origin)?.catch(() => {});
    } catch {
      // An unusable endpoint is reported when the recording is sent
    }
  }

  cleanup() {
    window.removeEventListener("api-key-changed", this._onApiKeyChanged);
  }
}

export default TranscriptionClient;
