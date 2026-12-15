const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const config = JSON.parse(fs.readFileSync(path.join(ROOT, "electron-builder.json"), "utf8"));

test("the project .env is never packed into the app", () => {
  const sections = [config, config.win, config.mac, config.linux];
  const patterns = sections
    .flatMap((section) => [...(section.files ?? []), ...(section.extraResources ?? [])])
    .map((entry) => (typeof entry === "string" ? entry : entry.from));

  assert.deepEqual(
    patterns.filter((pattern) => pattern.includes(".env")),
    []
  );
});

test("uninstalling does not delete the models of OpenWhispr", () => {
  const script = fs.readFileSync(path.join(ROOT, config.nsis.include), "utf8");
  assert.doesNotMatch(script, /RMDir|openwhispr/i);
});
