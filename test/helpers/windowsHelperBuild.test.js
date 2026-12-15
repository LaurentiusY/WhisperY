const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { obtainHelper } = require("../../scripts/lib/windows-helper-build");

const ROOT = path.join(__dirname, "../..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");

function run({ isCi = false, upToDate = false, compiles = false, downloads = false }) {
  const calls = [];
  const step = (name, result) => () => {
    calls.push(name);
    return result;
  };
  const obtain = () =>
    obtainHelper({
      isCi,
      isUpToDate: () => upToDate,
      compile: step("compile", compiles),
      download: step("download", downloads),
    });
  return { calls, obtain };
}

test("the project's own source is compiled before a download is tried", () => {
  const { calls, obtain } = run({ compiles: true, downloads: true });
  assert.equal(obtain(), "compiled");
  assert.deepEqual(calls, ["compile"]);
});

test("a local build without a compiler falls back to the download", () => {
  const { calls, obtain } = run({ downloads: true });
  assert.equal(obtain(), "downloaded");
  assert.deepEqual(calls, ["compile", "download"]);
});

test("a local build continues when neither way works", () => {
  assert.equal(run({}).obtain(), "missing");
});

test("a local build keeps a helper that is up to date", () => {
  const { calls, obtain } = run({ upToDate: true });
  assert.equal(obtain(), "up-to-date");
  assert.deepEqual(calls, []);
});

test("CI stops instead of shipping a downloaded helper", () => {
  const { calls, obtain } = run({ isCi: true, downloads: true });
  assert.throws(obtain, /compile/i);
  assert.deepEqual(calls, ["compile"]);
});

test("CI compiles even if a helper is already there", () => {
  const { calls, obtain } = run({ isCi: true, upToDate: true, compiles: true });
  assert.equal(obtain(), "compiled");
  assert.deepEqual(calls, ["compile"]);
});

test("the release build sets up a compiler and downloads no upstream helpers", () => {
  const workflow = read(".github/workflows/release.yml");
  const prebuild = JSON.parse(read("package.json")).scripts["prebuild:win"];

  assert.match(workflow, /msvc-dev-cmd/);
  assert.doesNotMatch(workflow, /download-windows-|path: resources\/bin\s*$/m);
  assert.match(prebuild, /compile:native/);
  assert.doesNotMatch(prebuild, /download:windows-/);
});
