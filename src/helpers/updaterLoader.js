const fs = require("fs");
const path = require("path");

/**
 * Only an installed Windows copy can replace itself. The portable version and
 * the zip have no uninstaller next to the program.
 */
function canUpdateItself({ platform, isPackaged, execPath, exists = fs.existsSync }) {
  if (platform !== "win32" || !isPackaged) return false;
  const uninstaller = `Uninstall ${path.win32.basename(execPath)}`;
  return exists(path.win32.join(path.win32.dirname(execPath), uninstaller));
}

/** @returns {object | null} electron-updater's autoUpdater, or null if this copy cannot update itself */
function loadUpdater(app, debugLogger) {
  const { platform, execPath } = process;
  if (!canUpdateItself({ platform, isPackaged: app.isPackaged, execPath })) return null;

  const { autoUpdater } = require("electron-updater");
  autoUpdater.autoDownload = false;
  // Windows may shut down before an installation that starts on quit is complete
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.disableWebInstaller = true;
  const log = (level) => (message) => debugLogger[level](String(message), undefined, "updates");
  autoUpdater.logger = {
    info: log("info"),
    warn: log("warn"),
    error: log("warn"),
  };
  return autoUpdater;
}

module.exports = { canUpdateItself, loadUpdater };
