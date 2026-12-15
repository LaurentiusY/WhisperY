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
