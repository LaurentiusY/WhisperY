export function getBaseLanguageCode(language: string | undefined): string {
  if (!language || language === "auto") return "";
  return language.split("-")[0];
}

