const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const channelsIn = (source, pattern) => new Set([...source.matchAll(pattern)].map((m) => m[1]));

const exposedChannels = () =>
  channelsIn(read("preload.js"), /ipcRenderer\.(?:invoke|send)\(\s*"([^"]+)"/g);
const mainProcessSource = () =>
  fs
    .readdirSync(path.join(root, "src/helpers"), { recursive: true })
    .filter((name) => name.endsWith(".js"))
    .reduce((source, name) => source + read(path.join("src/helpers", name)), read("main.js"));
const handledChannels = () =>
  channelsIn(mainProcessSource(), /ipcMain\.(?:handle|on)\(\s*"([^"]+)"/g);
const difference = (a, b) => [...a].filter((channel) => !b.has(channel)).sort();

test("every channel exposed by preload has a main-process handler", () => {
  assert.deepEqual(difference(exposedChannels(), handledChannels()), []);
});

test("every main-process handler is exposed by preload", () => {
  assert.deepEqual(difference(handledChannels(), exposedChannels()), []);
});
