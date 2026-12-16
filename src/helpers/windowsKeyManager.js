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
    this.isKeyDown = false;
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
      this.isKeyDown = true;
      this.emit("key-down", key);
      return;
    }

    if (line === "KEY_UP") {
      debugLogger.debug("[WindowsKeyManager] KEY_UP detected", { key });
      this.isKeyDown = false;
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

    // After stop() or a restart, this process is no longer this.process. What it still
    // reports must not affect its successor.
    const proc = this.process;

    let lineBuffer = "";
    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (chunk) => {
      if (this.process !== proc) return;
      lineBuffer += chunk;
      const lines = lineBuffer.split(/\r?\n/);
      lineBuffer = lines.pop();
      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        this.handleOutputLine(line, key);
      }
    });

    proc.stderr.setEncoding("utf8");
    proc.stderr.on("data", (data) => {
      const message = data.toString().trim();
      if (message.length > 0) {
        // Native binary logs to stderr for info messages, don't treat as error
        debugLogger.debug("[WindowsKeyManager] Native stderr", { message });
      }
    });

    proc.on("error", (error) => {
      if (this.process !== proc) return;
      this.process = null;
      this.releaseKey();
      this.reportError(error);
    });

    proc.on("exit", (code, signal) => {
      if (this.process !== proc) return;

      const trailingLine = lineBuffer.trim();
      if (trailingLine) {
        this.handleOutputLine(trailingLine, key);
        lineBuffer = "";
      }

      this.process = null;
      this.isReady = false;
      this.releaseKey();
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
    this.releaseKey();
  }

  /** Without a listener, the release of a held key would never be seen and a recording would go on */
  releaseKey() {
    if (!this.isKeyDown) return;
    this.isKeyDown = false;
    this.emit("key-up");
  }

  /**
   * Report an error (only once per session to avoid log spam)
   */
  reportError(error) {
    if (this.hasReportedError) {
      return;
    }
    this.hasReportedError = true;

    debugLogger.warn("[WindowsKeyManager] Error occurred", { error: error.message });
    this.emit("error", error);
  }
}

module.exports = WindowsKeyManager;
