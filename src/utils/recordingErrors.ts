import type { TFunction } from "i18next";

const TITLE_KEYS: Record<string, string> = {
  AUTH_EXPIRED: "hooks.audioRecording.errorTitles.sessionExpired",
  OFFLINE: "hooks.audioRecording.errorTitles.offline",
  LIMIT_REACHED: "hooks.audioRecording.errorTitles.dailyLimitReached",
  TIMEOUT: "hooks.audioRecording.errorTitles.timeout",
  ENDPOINT_INVALID: "hooks.audioRecording.errorTitles.invalidEndpoint",
};

const DESCRIPTION_KEYS: Record<string, string> = {
  TIMEOUT: "hooks.audioRecording.errorDescriptions.timeout",
  ENDPOINT_INVALID: "transcription.endpointUrlInvalid",
};

export function getRecordingErrorTitle(
  error: { code?: string; title: string },
  t: TFunction
): string {
  const key = TITLE_KEYS[error.code ?? ""];
  return key ? t(key) : error.title;
}

export function getRecordingErrorDescription(
  error: { code?: string; description?: string },
  t: TFunction
): string | undefined {
  const key = DESCRIPTION_KEYS[error.code ?? ""];
  return key ? t(key) : error.description;
}
