const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "../../src");
const LOCALES = path.join(SRC, "locales");

const readKey = (translation, key) =>
  key.split(".").reduce((node, part) => (node ? node[part] : undefined), translation);

test("every transcription model description is translated in all languages", () => {
  const source = fs.readFileSync(path.join(SRC, "components/TranscriptionModelPicker.tsx"), "utf8");
  const keys = [...source.matchAll(/descriptionKey: "([^"]+)"/g)].map((match) => match[1]);
  assert.ok(keys.length > 0, "no description keys found");

  const languages = fs
    .readdirSync(LOCALES, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

  const missing = languages.flatMap((language) => {
    const file = path.join(LOCALES, language, "translation.json");
    const translation = JSON.parse(fs.readFileSync(file, "utf8"));
    return keys
      .filter((key) => typeof readKey(translation, key) !== "string")
      .map((key) => `${language}: ${key}`);
  });

  assert.deepEqual(missing, []);
});
