// OpenAI keys, and keys of any kind that a server has partly masked, such as "abc***xyz"
const KEY_PATTERNS = [/\bsk-[\w*.-]+/g, /[\w.-]*\*{3,}[\w.-]*/g];

/** Servers may repeat the key in error messages, which end up in the history and the logs. */
export function redactApiKeys(text: string, apiKey?: string | null): string {
  const withoutOwnKey = apiKey ? text.replaceAll(apiKey, "[API key]") : text;
  return KEY_PATTERNS.reduce(
    (result, pattern) => result.replace(pattern, "[API key]"),
    withoutOwnKey
  );
}
