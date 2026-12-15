const { spawn: nodeSpawn } = require("child_process");
const debugLogger = require("./debugLogger");

const ANSWER_TIMEOUT_MS = 2000;

/**
 * Sends the paste shortcut through windows-paste-helper.exe, which keeps running so
 * that a paste does not have to wait for a new process.
 */
class WindowsPasteHelper {
  constructor({ resolveBinary, spawn = nodeSpawn, timeoutMs = ANSWER_TIMEOUT_MS }) {
    this.resolveBinary = resolveBinary;
    this.spawn = spawn;
    this.timeoutMs = timeoutMs;
    this.process = null;
    this.isReady = false;
    this.finishPaste = null;
  }

  /** @returns {boolean} whether a process is running */
  start() {
    if (this.process) return true;
    const binaryPath = this.resolveBinary();
    if (!binaryPath) return false;

    let child;
    try {
      child = this.spawn(binaryPath, [], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
    } catch (error) {
      debugLogger.warn("Paste helper could not be started", { error: error.message }, "clipboard");
      return false;
    }
    this.process = child;
    this.isReady = false;

    let buffer = "";
    child.stdout.on("data", (chunk) => {
      if (this.process !== child) return;
      const lines = (buffer + chunk).split(/\r?\n/);
      buffer = lines.pop();
      lines.forEach((line) => this._handleLine(line));
    });
    // The close event follows and settles a pending paste
    child.stdin.on("error", () => {});
    child.on("error", (error) => {
      debugLogger.warn("Paste helper failed", { error: error.message }, "clipboard");
      this._handleEnd(child);
    });
    child.on("close", () => this._handleEnd(child));
    return true;
  }

  /**
   * - "pasted": the shortcut was sent
   * - "not-sent": no key was pressed, so another method may be tried
   * - "unknown": the shortcut may have been sent; trying again could paste twice
   * @returns {Promise<"pasted" | "not-sent" | "unknown">}
   */
  paste() {
    if (this.finishPaste || !this.start()) return Promise.resolve("not-sent");

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        debugLogger.warn("Paste helper did not answer", undefined, "clipboard");
        this.finishPaste?.("unknown");
        this.stop();
      }, this.timeoutMs);

      this.finishPaste = (outcome) => {
        clearTimeout(timer);
        this.finishPaste = null;
        resolve(outcome);
      };
      this.process.stdin.write("PASTE\n");
    });
  }

  stop() {
    const child = this.process;
    this.process = null;
    child?.kill();
  }

  _handleLine(line) {
    if (line === "READY") this.isReady = true;
    else if (line === "PASTE_OK") this.finishPaste?.("pasted");
    else if (line.startsWith("NOT_SENT")) this.finishPaste?.("not-sent");
    else if (line) this.finishPaste?.("unknown");
  }

  _handleEnd(child) {
    if (this.process !== child) return;
    this.process = null;
    // It reads commands only after it has reported READY
    this.finishPaste?.(this.isReady ? "unknown" : "not-sent");
  }
}

module.exports = WindowsPasteHelper;
