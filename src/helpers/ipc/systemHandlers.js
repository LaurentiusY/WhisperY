const { ipcMain, app, shell, BrowserWindow } = require("electron");
const path = require("path");
const fs = require("fs");
const debugLogger = require("../debugLogger");

/** Pasting, media playback, updates, logs and resetting the app */
function registerSystemHandlers({
  databaseManager,
  clipboardManager,
  windowManager,
  updateManager,
  audioStorageManager,
}) {
  ipcMain.handle("paste-text", async (event, text, options) => {
    // If the floating dictation panel currently has focus, dismiss it so the
    // paste keystroke lands in the user's target app instead of the overlay.
    const mainWindow = windowManager?.mainWindow;
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused()) {
      mainWindow.blur();
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    return await clipboardManager.pasteText(text, options);
  });

  ipcMain.handle("preconnect-transcription-server", (event, origin) => {
    if (!/^https?:\/\//.test(origin)) return;
    event.sender.session.preconnect({ url: origin, numSockets: 1 });
  });

  ipcMain.handle("pause-media-playback", () => {
    const mediaPlayer = require("../mediaPlayer");
    return mediaPlayer.pauseMedia();
  });

  ipcMain.handle("resume-media-playback", () => {
    const mediaPlayer = require("../mediaPlayer");
    return mediaPlayer.resumeMedia();
  });

  ipcMain.handle("open-external", async (event, url) => {
    try {
      await shell.openExternal(url);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle("get-update-state", () => updateManager.getState());
  ipcMain.handle("check-for-updates", () => updateManager.check());
  ipcMain.handle("download-update", () => updateManager.download());
  ipcMain.handle("install-update", () => updateManager.install());

  ipcMain.handle("get-log-level", async () => {
    return debugLogger.getLevel();
  });

  ipcMain.handle("app-log", async (event, entry) => {
    debugLogger.logEntry(entry);
    return { success: true };
  });

  ipcMain.handle("get-debug-state", async () => {
    try {
      return {
        enabled: debugLogger.isEnabled(),
        logPath: debugLogger.getLogPath(),
        logLevel: debugLogger.getLevel(),
      };
    } catch (error) {
      debugLogger.error("Failed to get debug state:", error);
      return { enabled: false, logPath: null, logLevel: "info" };
    }
  });

  ipcMain.handle("set-debug-logging", async (event, enabled) => {
    try {
      const envPath = path.join(app.getPath("userData"), ".env");

      // Read current .env content
      let envContent = "";
      if (fs.existsSync(envPath)) {
        envContent = fs.readFileSync(envPath, "utf8");
      }

      // Parse lines
      const lines = envContent.split("\n");
      const logLevelIndex = lines.findIndex((line) =>
        line.trim().startsWith("OPENWHISPR_LOG_LEVEL=")
      );

      if (enabled) {
        // Set to debug
        if (logLevelIndex !== -1) {
          lines[logLevelIndex] = "OPENWHISPR_LOG_LEVEL=debug";
        } else {
          // Add new line
          if (lines.length > 0 && lines[lines.length - 1] !== "") {
            lines.push("");
          }
          lines.push("# Debug logging setting");
          lines.push("OPENWHISPR_LOG_LEVEL=debug");
        }
      } else {
        // Remove or set to info
        if (logLevelIndex !== -1) {
          lines[logLevelIndex] = "OPENWHISPR_LOG_LEVEL=info";
        }
      }

      // Write back
      fs.writeFileSync(envPath, lines.join("\n"), "utf8");

      // Update environment variable
      process.env.OPENWHISPR_LOG_LEVEL = enabled ? "debug" : "info";

      // Refresh logger state
      debugLogger.refreshLogLevel();

      return {
        success: true,
        enabled: debugLogger.isEnabled(),
        logPath: debugLogger.getLogPath(),
      };
    } catch (error) {
      debugLogger.error("Failed to set debug logging:", error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle("open-logs-folder", async () => {
    try {
      const logsDir = path.join(app.getPath("userData"), "logs");
      await shell.openPath(logsDir);
      return { success: true };
    } catch (error) {
      debugLogger.error("Failed to open logs folder:", error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle("cleanup-app", async (event) => {
    const errors = [];
    const mainWindow = windowManager.mainWindow;

    // Close DB connection before deleting the file
    try {
      databaseManager?.db?.close();
    } catch (e) {
      errors.push(`DB close: ${e.message}`);
    }

    // Delete audio files
    try {
      audioStorageManager.deleteAllAudio();
    } catch (e) {
      errors.push(`Audio delete: ${e.message}`);
    }

    // Delete database file + WAL/SHM
    try {
      const dbPath = path.join(
        app.getPath("userData"),
        process.env.NODE_ENV === "development" ? "transcriptions-dev.db" : "transcriptions.db"
      );
      if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
      if (fs.existsSync(dbPath + "-wal")) fs.unlinkSync(dbPath + "-wal");
      if (fs.existsSync(dbPath + "-shm")) fs.unlinkSync(dbPath + "-shm");
    } catch (e) {
      errors.push(`DB file: ${e.message}`);
    }

    // Delete .env file
    try {
      const envPath = path.join(app.getPath("userData"), ".env");
      if (fs.existsSync(envPath)) fs.unlinkSync(envPath);
    } catch (e) {
      errors.push(`Env file: ${e.message}`);
    }

    // Clear session cookies
    try {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (win) await win.webContents.session.clearStorageData({ storages: ["cookies"] });
    } catch (e) {
      errors.push(`Cookies: ${e.message}`);
    }

    // Clear localStorage
    if (mainWindow?.webContents) {
      try {
        await mainWindow.webContents.executeJavaScript("localStorage.clear()");
      } catch (e) {
        errors.push(`localStorage: ${e.message}`);
      }
    }

    if (errors.length > 0) {
      debugLogger.warn("Cleanup completed with errors", { errors }, "cleanup");
    }

    return { success: errors.length === 0, message: "Cleanup completed", errors };
  });
}

module.exports = registerSystemHandlers;
