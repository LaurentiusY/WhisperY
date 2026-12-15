const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const SRC = path.join(ROOT, "src");
const LOCALES = path.join(SRC, "locales");
const SOURCE_FILE = /\.(js|jsx|ts|tsx)$/;
const SKIPPED_DIRS = new Set(["locales", "dist", "node_modules"]);
// i18next picks a suffixed key such as "daysAgo_one" when a count is passed
const PLURAL_SUFFIXES = ["", "_zero", "_one", "_two", "_few", "_many", "_other"];

const listSources = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return SKIPPED_DIRS.has(entry.name) ? [] : listSources(full);
    return SOURCE_FILE.test(entry.name) ? [full] : [];
  });

const findKeys = (file) => {
  const source = fs.readFileSync(file, "utf8");
  const calls = source.matchAll(/\bt\(\s*["'`]([\w-]+(?:\.[\w-]+)+)["'`]/g);
  const descriptions = source.matchAll(/descriptionKey: "([^"]+)"/g);
  // Lookup tables such as TIMEOUT: "hooks.audioRecording.errorTitles.timeout"
  const errorCodes = source.matchAll(/\b[A-Z_]+: "([a-z]\w*(?:\.\w+)+)"/g);
  return [...calls, ...descriptions, ...errorCodes].map((match) => match[1]);
};

const readKey = (translation, key) =>
  key.split(".").reduce((node, part) => (node ? node[part] : undefined), translation);

const hasKey = (translation, key) =>
  PLURAL_SUFFIXES.some((suffix) => typeof readKey(translation, key + suffix) === "string");

test("every translation key used in the code exists in all languages", () => {
  const files = [path.join(ROOT, "main.js"), ...listSources(SRC)];
  const keys = [...new Set(files.flatMap(findKeys))];
  assert.ok(keys.length > 100, `expected to find the UI keys, found ${keys.length}`);

  const languages = fs
    .readdirSync(LOCALES, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

  const missing = languages.flatMap((language) => {
    const file = path.join(LOCALES, language, "translation.json");
    const translation = JSON.parse(fs.readFileSync(file, "utf8"));
    return keys.filter((key) => !hasKey(translation, key)).map((key) => `${language}: ${key}`);
  });

  assert.deepEqual(missing, []);
});
