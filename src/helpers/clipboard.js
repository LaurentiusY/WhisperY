const { clipboard, ClipboardItem } = require("electron");
const { execFile } = require("child_process");
const debugLogger = require("./debugLogger");
const { resolveNativeHelper } = require("./nativeHelper");
const WindowsPasteHelper = require("./windowsPasteHelper");

// Some programs create what they copied only when it is read, which can take long
const SAVE_TIMEOUT_MS = 1000;
// The target app reads the clipboard some time after the key press
const HELPER_RESTORE_DELAY_MS = 120;
const POWERSHELL_PASTE_DELAY_MS = 40;
const POWERSHELL_RESTORE_DELAY_MS = 80;
const POWERSHELL_TIMEOUT_MS = 5000;
const POWERSHELL_ARGS = [
  "-NoProfile",
  "-NonInteractive",
  "-WindowStyle",
  "Hidden",
  "-ExecutionPolicy",
  "Bypass",
  "-Command",
  "[void][System.Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms');[System.Windows.Forms.SendKeys]::SendWait('^v')",
];
// Formats that only the program that copied them can use. Some point to its windows.
const PRIVATE_FORMAT_PREFIX = "electron application/";
const PASTE_MANUALLY = "Text is copied to clipboard - please paste manually with Ctrl+V.";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`No answer after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

class ClipboardManager {
  constructor() {
    this.windowsPasteHelper = new WindowsPasteHelper({
      resolveBinary: () => resolveNativeHelper("windows-paste-helper.exe"),
    });
  }

  // Returns null if there is nothing that could be put back
  async _saveClipboard() {
    try {
      return await withTimeout(this._readClipboard(), SAVE_TIMEOUT_MS);
    } catch (error) {
      debugLogger.warn("Clipboard could not be saved", { error: error.message }, "clipboard");
      return null;
    }
  }

  async _readClipboard() {
    const items = await clipboard.read();
    // The content can only be read until the clipboard changes
    const saved = await Promise.all(items.map((item) => this._readItem(item)));
    const hadContent = items.some((item) => item.types.length > 0);
    const contents = saved.filter((content) => Object.keys(content).length > 0);
    return hadContent && contents.length === 0 ? null : contents;
  }

  async _readItem(item) {
    const types = item.types.filter((type) => !type.startsWith(PRIVATE_FORMAT_PREFIX));
    const results = await Promise.allSettled(types.map((type) => item.getType(type)));
    return Object.fromEntries(
      types
        .map((type, index) => [type, results[index]])
        .filter(([, result]) => result.status === "fulfilled")
        .map(([type, result]) => [type, result.value])
    );
  }

  async _restoreClipboard(contents) {
    try {
      if (contents.length === 0) await clipboard.clear();
      else await clipboard.write(contents.map((content) => new ClipboardItem(content)));
    } catch (error) {
      debugLogger.warn("Clipboard could not be restored", { error: error.message }, "clipboard");
    }
  }

  async pasteText(text, { restoreClipboard = true } = {}) {
    const startTime = Date.now();
    const original = restoreClipboard ? await this._saveClipboard() : null;
    await clipboard.writeText(text);

    const { method, restoreDelayMs } = await this._sendPasteKeys();
    if (original) setTimeout(() => this._restoreClipboard(original), restoreDelayMs);
    debugLogger.debug("Text pasted", { method, elapsedMs: Date.now() - startTime }, "clipboard");
  }

  async _sendPasteKeys() {
    const outcome = await this.windowsPasteHelper.paste();
    if (outcome === "pasted") return { method: "helper", restoreDelayMs: HELPER_RESTORE_DELAY_MS };
    if (outcome === "unknown") {
      throw new Error("The text may not have been pasted. It is still in the clipboard.");
    }
    await this._pasteWithPowerShell();
    return { method: "powershell", restoreDelayMs: POWERSHELL_RESTORE_DELAY_MS };
  }

  async _pasteWithPowerShell() {
    await wait(POWERSHELL_PASTE_DELAY_MS);
    await new Promise((resolve, reject) => {
      const options = { timeout: POWERSHELL_TIMEOUT_MS, windowsHide: true };
      execFile("powershell.exe", POWERSHELL_ARGS, options, (error, _stdout, stderr) => {
        if (!error) return resolve();
        debugLogger.warn(
          "PowerShell paste failed",
          { code: error.code, killed: error.killed, stderr },
          "clipboard"
        );
        const reason = error.killed ? "Paste operation timed out" : "Windows paste failed";
        reject(new Error(`${reason}. ${PASTE_MANUALLY}`));
      });
    });
  }
}

module.exports = ClipboardManager;
