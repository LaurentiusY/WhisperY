import { getBaseLanguageCode } from "./languageSupport";

/** Servers cut or reject long hints, so the dictionary is limited. */
const MAX_DICTIONARY_CHARS = 900;
const DICTIONARY_SEPARATOR = ", ";

const FILE_EXTENSIONS = ["webm", "ogg", "mp4", "mpeg", "wav"] as const;

interface TranscriptionRequest {
  audio: Blob;
  model: string;
  preferredLanguage: string | undefined;
  dictionary: readonly string[];
}

function getFileName(mimeType: string): string {
  const type = FILE_EXTENSIONS.find((name) => mimeType.includes(name)) ?? "webm";
  return `audio.${type === "mpeg" ? "mp3" : type}`;
}

/** Also matches dated versions and names with a relay's prefix, such as "openai/gpt-transcribe". */
function usesKeywordHints(model: string): boolean {
  return /(^|\/)gpt-transcribe(-|$)/.test(model);
}

/** Keeps whole words only, so that the server never gets a partial one. */
function fitDictionary(words: readonly string[]): string[] {
  let length = -DICTIONARY_SEPARATOR.length;
  const firstTooMany = words.findIndex((word) => {
    length += DICTIONARY_SEPARATOR.length + word.length;
    return length > MAX_DICTIONARY_CHARS;
  });
  return firstTooMany === -1 ? [...words] : words.slice(0, firstTooMany);
}

type FormField = [name: string, value: string];

function getPromptFields({ preferredLanguage, dictionary }: TranscriptionRequest): FormField[] {
  const language = getBaseLanguageCode(preferredLanguage);
  const prompt = fitDictionary(dictionary).join(DICTIONARY_SEPARATOR);
  return [
    ...(language ? [["language", language] as FormField] : []),
    ...(prompt ? [["prompt", prompt] as FormField] : []),
  ];
}

/** gpt-transcribe rejects the whole request if a keyword has one of these characters. */
const REJECTED_IN_KEYWORDS = /[<>\r\n]/;

function getKeywordFields({ preferredLanguage, dictionary }: TranscriptionRequest): FormField[] {
  const baseLanguage = getBaseLanguageCode(preferredLanguage);
  // Chinese is the only language for which the API accepts a region
  const language = baseLanguage === "zh" ? preferredLanguage?.toLowerCase() : baseLanguage;
  const keywords = dictionary
    .map((word) => word.trim())
    .filter((word) => word && !REJECTED_IN_KEYWORDS.test(word));
  return [
    ...(language ? [["languages[]", language] as FormField] : []),
    ...fitDictionary(keywords).map((word): FormField => ["keywords[]", word]),
  ];
}

/**
 * Chromium keeps connections with and without credentials apart, and the one that is opened
 * during the recording has them. Only packaged pages can use it: on the dev server's page,
 * "include" would need CORS headers that transcription servers do not send.
 */
export function getRequestCredentials(pageProtocol: string): RequestCredentials {
  return pageProtocol === "file:" ? "include" : "same-origin";
}

/** Builds the body for POST /audio/transcriptions. The model name is sent as the user entered it. */
export function buildTranscriptionForm(request: TranscriptionRequest): FormData {
  const form = new FormData();
  form.append("file", request.audio, getFileName(request.audio.type));
  form.append("model", request.model);

  const fields = usesKeywordHints(request.model)
    ? getKeywordFields(request)
    : getPromptFields(request);
  fields.forEach(([name, value]) => form.append(name, value));
  return form;
}
