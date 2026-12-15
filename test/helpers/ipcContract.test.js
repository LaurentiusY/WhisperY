const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const channelsIn = (source, pattern) => new Set([...source.matchAll(pattern)].map((m) => m[1]));

// Leftovers of features removed in the fork. Nothing in the app reaches them;
// delete entries here as the dead bridge methods are cleaned up.
const KNOWN_DEAD_CHANNELS = [
  "check-system-audio-access",
  "get-update-notification-data",
  "request-system-audio-access",
  "update-notification-ready",
  "update-notification-respond",
];

test("every channel exposed by preload has a main-process handler", () => {
  const exposed = channelsIn(read("preload.js"), /ipcRenderer\.(?:invoke|send)\(\s*"([^"]+)"/g);
  const handled = channelsIn(
    read("main.js") + read("src/helpers/ipcHandlers.js"),
    /ipcMain\.(?:handle|on)\(\s*"([^"]+)"/g
  );

  const missing = [...exposed].filter((channel) => !handled.has(channel)).sort();
  assert.deepEqual(missing, KNOWN_DEAD_CHANNELS);
});
