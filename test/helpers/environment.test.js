const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");

const MANAGED_KEYS = ["OPENAI_API_KEY", "UI_LANGUAGE"];

// Runs the callback against a throwaway userData folder holding the given .env content.
async function withEnvFile(content, run) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "whispery-env-"));
  const envPath = path.join(userData, ".env");
  if (content !== null) fs.writeFileSync(envPath, content);

  const originalLoad = Module._load;
  const originalEnv = { ...process.env };
  const originalResourcesPath = process.resourcesPath;
  MANAGED_KEYS.forEach((key) => delete process.env[key]);
  process.resourcesPath = userData;
  Module._load = function (request, ...rest) {
    if (request === "electron") return { app: { getPath: () => userData } };
    if (request === "./i18nMain") return { normalizeUiLanguage: (language) => language };
    if (request === "dotenv") return { config: () => ({}) };
    return originalLoad.call(this, request, ...rest);
  };

  try {
    const modulePath = require.resolve("../../src/helpers/environment");
    delete require.cache[modulePath];
    const EnvironmentManager = require(modulePath);
    await run(new EnvironmentManager(), () => fs.readFileSync(envPath, "utf8"));
  } finally {
    Module._load = originalLoad;
    process.env = originalEnv;
    process.resourcesPath = originalResourcesPath;
    fs.rmSync(userData, { recursive: true, force: true });
  }
}

test("saving a setting keeps the debug logging switch", async () => {
  const before = "UI_LANGUAGE=en\n\n# Debug logging setting\nOPENWHISPR_LOG_LEVEL=debug\n";
  await withEnvFile(before, async (manager, readEnv) => {
    manager.saveOpenAIKey("new-key");
    await manager.saveAllKeysToEnvFile();
    await manager.saveAllKeysToEnvFile();

    const lines = readEnv().split("\n");
    assert.equal(lines.filter((line) => line === "OPENWHISPR_LOG_LEVEL=debug").length, 1);
    assert.equal(lines.filter((line) => line === "OPENAI_API_KEY=new-key").length, 1);
  });
});

test("a log level that only comes from the shell is not written to .env", async () => {
  await withEnvFile("UI_LANGUAGE=en\n", async (manager, readEnv) => {
    process.env.OPENWHISPR_LOG_LEVEL = "debug";
    await manager.saveAllKeysToEnvFile();
    assert.ok(!readEnv().includes("OPENWHISPR_LOG_LEVEL"));
  });
});

test("cleared settings are removed and a missing .env is created", async () => {
  await withEnvFile("OPENAI_API_KEY=old-key\n", async (manager, readEnv) => {
    manager.saveOpenAIKey("");
    await manager.saveAllKeysToEnvFile();
    assert.ok(!readEnv().includes("OPENAI_API_KEY"));
  });
  await withEnvFile(null, async (manager, readEnv) => {
    manager.saveOpenAIKey("first-key");
    await manager.saveAllKeysToEnvFile();
    assert.ok(readEnv().includes("OPENAI_API_KEY=first-key"));
  });
});

test("overlapping saves do not lose the debug logging switch", async () => {
  await withEnvFile("OPENWHISPR_LOG_LEVEL=debug\n", async (manager, readEnv) => {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const first = manager.saveAllKeysToEnvFile();
      await new Promise((resolve) => setImmediate(resolve));
      await Promise.all([first, manager.saveAllKeysToEnvFile()]);
    }
    assert.ok(readEnv().includes("OPENWHISPR_LOG_LEVEL=debug"));
  });
});
