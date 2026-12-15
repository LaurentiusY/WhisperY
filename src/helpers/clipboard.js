const { clipboard } = require("electron");
const { execFile } = require("child_process");
const debugLogger = require("./debugLogger");
const { resolveNativeHelper } = require("./nativeHelper");
const WindowsPasteHelper = require("./windowsPasteHelper");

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
const PASTE_MANUALLY = "Text is copied to clipboard - please paste manually with Ctrl+V.";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class ClipboardManager {
  constructor() {
    this.windowsPasteHelper = new WindowsPasteHelper({
      resolveBinary: () => resolveNativeHelper("windows-paste-helper.exe"),
    });
  }

  _saveClipboard() {
    const formats = clipboard.availableFormats();
    if (formats.some((f) => f.startsWith("image/"))) {
      return { type: "image", data: clipboard.readImage() };
    }
    if (formats.includes("text/html")) {
      return { type: "html", text: clipboard.readText(), html: clipboard.readHTML() };
    }
    return { type: "text", data: clipboard.readText() };
  }

  _restoreClipboard(original) {
    if (original.type === "image") {
      if (!original.data.isEmpty()) clipboard.writeImage(original.data);
    } else if (original.type === "html") {
      clipboard.write({ text: original.text, html: original.html });
    } else {
      clipboard.writeText(original.data);
    }
  }

  async pasteText(text, { restoreClipboard = true } = {}) {
    const startTime = Date.now();
    const original = restoreClipboard ? this._saveClipboard() : null;
    clipboard.writeText(text);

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
