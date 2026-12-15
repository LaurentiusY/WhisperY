const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const SCRIPT = path.join(__dirname, "../../cleanup.js");
const APP_DATA_BY_PLATFORM = { win32: "AppData", darwin: "Library/Application Support" };

test("clean removes only WhisperY's development database", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "whispery-clean-"));
  const appData = path.join(home, APP_DATA_BY_PLATFORM[process.platform] || ".config");
  const create = (folder, name) => {
    const file = path.join(appData, folder, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "x");
    return file;
  };

  try {
    const removed = ["", "-wal", "-shm"].map((suffix) =>
      create("WhisperY-development", `transcriptions-dev.db${suffix}`)
    );
    const kept = [
      create("WhisperY-development", ".env"),
      create("WhisperY", "transcriptions.db"),
      create("open-whispr", "transcriptions-dev.db"),
    ];

    // The script also deletes build folders relative to the working directory
    execFileSync(process.execPath, [SCRIPT], {
      cwd: home,
      env: { ...process.env, HOME: home, USERPROFILE: home, APPDATA: appData },
    });

    assert.deepEqual(removed.filter(fs.existsSync), []);
    assert.deepEqual(
      kept.filter((file) => !fs.existsSync(file)),
      []
    );
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
