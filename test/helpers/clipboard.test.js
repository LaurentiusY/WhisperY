const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

// Like Electron 45: items that were read cannot be written again, and their content
// is gone once the clipboard has changed.
class FakeClipboardItem {
  constructor(content) {
    this.content = content;
    this.types = Object.keys(content);
  }
  async getType(type) {
    if (this.isStale?.()) throw new Error("The clipboard has changed");
    if (this.content[type] instanceof Error) throw this.content[type];
    return this.content[type];
  }
}

const state = { content: {}, version: 0, readError: null, warnings: [] };
const setContent = (content) => {
  state.content = content;
  state.version += 1;
};
const clipboard = {
  async read() {
    if (state.readError) throw state.readError;
    const item = new FakeClipboardItem(state.content);
    const { version } = state;
    item.isStale = () => state.version !== version;
    return [item];
  },
  async write(items) {
    if (items.some((item) => item.isStale)) throw new Error("Not a new ClipboardItem");
    setContent(items[0].content);
  },
  async writeText(text) {
    setContent({ "text/plain": text });
  },
  async clear() {
    setContent({});
  },
};

const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "electron") return { clipboard, ClipboardItem: FakeClipboardItem };
  if (request === "./debugLogger") {
    return { debug() {}, warn: (...args) => state.warnings.push(JSON.stringify(args)) };
  }
  if (request === "./nativeHelper") return { resolveNativeHelper: () => null };
  return originalLoad.call(this, request, ...rest);
};
const ClipboardManager = require("../../src/helpers/clipboard");
Module._load = originalLoad;

async function pasteOver(content, options) {
  state.readError = options?.readError ?? null;
  state.warnings = [];
  setContent(content);
  const manager = new ClipboardManager();
  let pasted = null;
  manager.windowsPasteHelper = {
    paste: async () => {
      pasted = state.content["text/plain"];
      return options?.outcome ?? "pasted";
    },
  };
  let error = null;
  await manager.pasteText("dictated", options).catch((e) => (error = e));
  const during = state.content;
  await new Promise((resolve) => setTimeout(resolve, 200));
  return { pasted, during, after: state.content, error };
}

for (const [name, content] of [
  ["text", { "text/plain": "old" }],
  ["formatted text", { "text/plain": "old", "text/html": "<b>old</b>", "text/rtf": "{old}" }],
  ["an image", { "image/png": "png bytes" }],
  ["an empty clipboard", {}],
]) {
  test(`restores ${name} after pasting`, async () => {
    const { pasted, during, after } = await pasteOver(content);
    assert.equal(pasted, "dictated");
    assert.deepEqual(during, { "text/plain": "dictated" });
    assert.deepEqual(after, content);
  });
}

test("keeps the dictated text if the clipboard is not to be restored", async () => {
  const { after } = await pasteOver({ "text/plain": "old" }, { restoreClipboard: false });
  assert.deepEqual(after, { "text/plain": "dictated" });
});

test("keeps the dictated text if it may not have been pasted", async () => {
  const { after, error } = await pasteOver({ "text/plain": "old" }, { outcome: "unknown" });
  assert.match(error.message, /still in the clipboard/);
  assert.deepEqual(after, { "text/plain": "dictated" });
});

test("leaves out private data of other programs and what cannot be read", async () => {
  const { after } = await pasteOver({
    "text/plain": "old",
    'electron application/osclipboard;format="DataObject"': "window handle",
    "text/html": new Error("unreadable"),
  });
  assert.deepEqual(after, { "text/plain": "old" });
});

test("pastes even if the clipboard cannot be saved, and then does not clear it", async () => {
  const { pasted, after, error } = await pasteOver(
    { "text/plain": "old" },
    { readError: new Error("busy") }
  );
  assert.equal(error, null);
  assert.equal(pasted, "dictated");
  assert.deepEqual(after, { "text/plain": "dictated" });
  assert.equal(state.warnings.length, 1);
});

test("pastes soon even if another program does not hand over its content", async () => {
  const startTime = Date.now();
  const { pasted, after } = await pasteOver({ "text/html": new Promise(() => {}) });
  assert.equal(pasted, "dictated");
  assert.deepEqual(after, { "text/plain": "dictated" });
  assert.ok(Date.now() - startTime < 2000);
});

test("does not clear a clipboard of which nothing could be saved", async () => {
  const { after } = await pasteOver({ "text/html": new Error("unreadable") });
  assert.deepEqual(after, { "text/plain": "dictated" });
});
