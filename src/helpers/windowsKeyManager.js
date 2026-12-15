/**
 * WindowsKeyManager - Handles key up/down detection for Push-to-Talk on Windows
 *
 * Uses a native Windows keyboard hook to detect when specific keys are
 * pressed and released, enabling Push-to-Talk functionality.
 */

const { spawn } = require("child_process");
const EventEmitter = require("events");
const debugLogger = require("./debugLogger");
const { resolveNativeHelper } = require("./nativeHelper");

class WindowsKeyManager extends EventEmitter {
  constructor() {
    super();
    this.process = null;
    this.hasReportedError = false;
    this.currentKey = null;
    this.isReady = false;
  }

  handleOutputLine(line, key) {
    if (line === "READY") {
      debugLogger.debug("[WindowsKeyManager] Listener ready", { key });
      this.isReady = true;
      this.emit("ready");
      return;
    }

    if (line === "KEY_DOWN") {
      debugLogger.debug("[WindowsKeyManager] KEY_DOWN detected", { key });
      this.emit("key-down", key);
      return;
    }

    if (line === "KEY_UP") {
      debugLogger.debug("[WindowsKeyManager] KEY_UP detected", { key });
      this.emit("key-up", key);
      return;
    }

    debugLogger.debug("[WindowsKeyManager] Unknown output", { line });
  }

  /**
   * Start listening for the specified key
   * @param {string} key - The key to listen for (e.g., "`", "F8", "F11", "CommandOrControl+F11")
   */
  start(key = "`") {
    // If already running with the same key, do nothing
    if (this.process && this.currentKey === key) {
      return;
    }

    // Stop any existing listener
    this.stop();

    const listenerPath = resolveNativeHelper("windows-key-listener.exe");
    if (!listenerPath) {
      // Binary not found - this is OK, Push-to-Talk will use fallback mode
      this.emit("unavailable", new Error("Windows key listener binary not found"));
      return;
    }

    this.hasReportedError = false;
    this.isReady = false;
    this.currentKey = key;

    debugLogger.debug("[WindowsKeyManager] Starting key listener", {
      key,
      binaryPath: listenerPath,
    });

    try {
      this.process = spawn(listenerPath, [key], {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
    } catch (error) {
      debugLogger.error("[WindowsKeyManager] Failed to spawn process", { error: error.message });
      this.reportError(error);
      return;
    }

    let lineBuffer = "";
    this.process.stdout.setEncoding("utf8");
    this.process.stdout.on("data", (chunk) => {
      lineBuffer += chunk;
      const lines = lineBuffer.split(/\r?\n/);
      lineBuffer = lines.pop();
      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        this.handleOutputLine(line, key);
      }
    });

    this.process.stderr.setEncoding("utf8");
    this.process.stderr.on("data", (data) => {
      const message = data.toString().trim();
      if (message.length > 0) {
        // Native binary logs to stderr for info messages, don't treat as error
        debugLogger.debug("[WindowsKeyManager] Native stderr", { message });
      }
    });

    const proc = this.process;

    proc.on("error", (error) => {
      if (this.process === proc) this.process = null;
      this.reportError(error);
    });

    proc.on("exit", (code, signal) => {
      const trailingLine = lineBuffer.trim();
      if (trailingLine) {
        this.handleOutputLine(trailingLine, key);
        lineBuffer = "";
      }

      if (this.process === proc) {
        this.process = null;
        this.isReady = false;
      }
      if (code !== 0) {
        this.reportError(
          new Error(
            `Windows key listener exited with code ${code ?? "null"} signal ${signal ?? "null"}`
          )
        );
      }
    });
  }

  /**
   * Stop the key listener
   */
  stop() {
    if (this.process) {
      debugLogger.debug("[WindowsKeyManager] Stopping key listener");
      try {
        this.process.kill();
      } catch {
        // Ignore kill errors
      }
      this.process = null;
    }
    this.isReady = false;
    this.currentKey = null;
  }

  /**
   * Report an error (only once per session to avoid log spam)
   */
  reportError(error) {
    if (this.hasReportedError) {
      return;
    }
    this.hasReportedError = true;

    if (this.process) {
      try {
        this.process.kill();
      } catch {
        // Ignore
      } finally {
        this.process = null;
      }
    }

    debugLogger.warn("[WindowsKeyManager] Error occurred", { error: error.message });
    this.emit("error", error);
  }
}

module.exports = WindowsKeyManager;
