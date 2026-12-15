const debugLogger = require("./debugLogger");
const AudioStorageManager = require("./audioStorage");
const registerWindowHandlers = require("./ipc/windowHandlers");
const registerHistoryHandlers = require("./ipc/historyHandlers");
const registerSettingsHandlers = require("./ipc/settingsHandlers");
const registerHotkeyHandlers = require("./ipc/hotkeyHandlers");
const registerSystemHandlers = require("./ipc/systemHandlers");

class IPCHandlers {
  constructor(managers) {
    this.databaseManager = managers.databaseManager;
    this.audioStorageManager = new AudioStorageManager();
    this._audioCleanupInterval = null;
    this._setupAudioCleanup();

    const context = { ...managers, audioStorageManager: this.audioStorageManager };
    registerWindowHandlers(context);
    registerHistoryHandlers(context);
    registerSettingsHandlers(context);
    registerHotkeyHandlers(context);
    registerSystemHandlers(context);
  }

  _setupAudioCleanup() {
    const DEFAULT_RETENTION_DAYS = 30;
    const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

    // Defer initial cleanup until after app is fully started to avoid blocking startup
    setTimeout(() => {
      try {
        this.audioStorageManager.cleanupExpiredAudio(DEFAULT_RETENTION_DAYS, this.databaseManager);
      } catch (error) {
        debugLogger.error(
          "Initial audio cleanup failed",
          { error: error.message },
          "audio-storage"
        );
      }
    }, 5000);

    // Set up periodic cleanup every 6 hours
    this._audioCleanupInterval = setInterval(() => {
      try {
        this.audioStorageManager.cleanupExpiredAudio(DEFAULT_RETENTION_DAYS, this.databaseManager);
      } catch (error) {
        debugLogger.error(
          "Periodic audio cleanup failed",
          { error: error.message },
          "audio-storage"
        );
      }
    }, SIX_HOURS_MS);
  }
}

module.exports = IPCHandlers;
