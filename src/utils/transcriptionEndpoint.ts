import { API_ENDPOINTS, buildApiUrl, normalizeBaseUrl } from "../config/constants";
import { isSecureEndpoint } from "./urlUtils";

/** Custom endpoints need https, or plain http on the local network. */
export function isValidCustomEndpoint(baseUrl: string): boolean {
  return isSecureEndpoint(normalizeBaseUrl(baseUrl));
}

/**
 * Throws for an unusable custom URL. Falling back to another server would send
 * the recording and the custom API key somewhere the user did not choose.
 */
export function getTranscriptionEndpoint(provider: string, customBaseUrl: string): string {
  if (provider !== "custom") return API_ENDPOINTS.TRANSCRIPTION;

  if (!isValidCustomEndpoint(customBaseUrl)) {
    throw Object.assign(new Error("The custom endpoint URL is missing or not allowed"), {
      code: "ENDPOINT_INVALID",
    });
  }
  return buildApiUrl(customBaseUrl, "/audio/transcriptions");
}
