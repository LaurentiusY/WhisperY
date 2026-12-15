const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const channelsIn = (source, pattern) => new Set([...source.matchAll(pattern)].map((m) => m[1]));

const exposedChannels = () =>
  channelsIn(read("preload.js"), /ipcRenderer\.(?:invoke|send)\(\s*"([^"]+)"/g);
const handledChannels = () =>
  channelsIn(
    read("main.js") + read("src/helpers/ipcHandlers.js"),
    /ipcMain\.(?:handle|on)\(\s*"([^"]+)"/g
  );
const difference = (a, b) => [...a].filter((channel) => !b.has(channel)).sort();

test("every channel exposed by preload has a main-process handler", () => {
  assert.deepEqual(difference(exposedChannels(), handledChannels()), []);
});

test("every main-process handler is exposed by preload", () => {
  assert.deepEqual(difference(handledChannels(), exposedChannels()), []);
});
