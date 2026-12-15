const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { isBuiltin } = require("node:module");
const path = require("node:path");

const ROOT = path.join(__dirname, "../..");
const config = JSON.parse(fs.readFileSync(path.join(ROOT, "electron-builder.json"), "utf8"));

test("the project .env is never packed into the app", () => {
  const sections = [config, config.win];
  const patterns = sections
    .flatMap((section) => [...(section.files ?? []), ...(section.extraResources ?? [])])
    .map((entry) => (typeof entry === "string" ? entry : entry.from));

  assert.deepEqual(
    patterns.filter((pattern) => pattern.includes(".env")),
    []
  );
});

test("every library that the main process loads is packed into the app", () => {
  const { dependencies } = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const helpers = path.join(ROOT, "src/helpers");
  const files = [
    ...["main.js", "preload.js"].map((name) => path.join(ROOT, name)),
    ...fs
      .readdirSync(helpers, { recursive: true })
      .filter((name) => name.endsWith(".js"))
      .map((name) => path.join(helpers, name)),
  ];
  const loaded = files
    .flatMap((file) => [...fs.readFileSync(file, "utf8").matchAll(/require\("([^."][^"]*)"\)/g)])
    .map(([, name]) => name)
    .filter((name) => name !== "electron" && !isBuiltin(name));

  assert.deepEqual([...new Set(loaded)].sort(), Object.keys(dependencies).sort());
});

test("Electron keeps its own texts for every language of the user interface", () => {
  const uiLanguages = fs
    .readdirSync(path.join(ROOT, "src/locales"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const regions = { en: "en-US", pt: "pt-BR" };

  assert.deepEqual(
    uiLanguages.map((language) => regions[language] ?? language).sort(),
    [...config.electronLanguages].sort()
  );
});

test("the installer can update without administrator rights", () => {
  assert.equal(config.nsis.oneClick, true);
  assert.equal(config.nsis.perMachine, false);
});

test("a release becomes public only after the build has uploaded every file", () => {
  const workflow = fs.readFileSync(path.join(ROOT, ".github/workflows/release.yml"), "utf8");
  const build = workflow.indexOf("--publish always");
  const publish = workflow.indexOf("--draft=false");
  assert.equal(config.publish.releaseType, "draft");
  assert.ok(build > 0 && publish > build);
});

test("uninstalling does not delete the models of OpenWhispr", () => {
  const script = fs.readFileSync(path.join(ROOT, config.nsis.include), "utf8");
  assert.doesNotMatch(script, /RMDir|openwhispr/i);
});
