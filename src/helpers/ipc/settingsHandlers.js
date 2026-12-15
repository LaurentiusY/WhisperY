const { ipcMain, app } = require("electron");
const debugLogger = require("../debugLogger");
const { changeLanguage } = require("../i18nMain");

/** API keys and the settings that the main process keeps */
function registerSettingsHandlers({ environmentManager, windowManager, getTrayManager }) {
  ipcMain.handle("get-openai-key", async (event) => {
    return environmentManager.getOpenAIKey();
  });

  ipcMain.handle("save-openai-key", async (event, key) => {
    return environmentManager.saveOpenAIKey(key);
  });

  ipcMain.handle("get-custom-transcription-key", async () => {
    return environmentManager.getCustomTranscriptionKey();
  });

  ipcMain.handle("save-custom-transcription-key", async (_event, key) => {
    return environmentManager.saveCustomTranscriptionKey(key);
  });

  ipcMain.handle("get-dictation-key", async () => {
    return environmentManager.getDictationKey();
  });

  ipcMain.handle("save-dictation-key", async (event, key) => {
    return environmentManager.saveDictationKey(key);
  });

  ipcMain.handle("get-activation-mode", async () => {
    return environmentManager.getActivationMode();
  });

  ipcMain.handle("get-ui-language", async () => {
    return environmentManager.getUiLanguage();
  });

  ipcMain.handle("set-ui-language", async (event, language) => {
    const result = environmentManager.saveUiLanguage(language);
    process.env.UI_LANGUAGE = result.language;
    changeLanguage(result.language);
    windowManager?.refreshLocalizedUi?.();
    getTrayManager?.()?.updateTrayMenu?.();
    return { success: true, language: result.language };
  });

  ipcMain.handle("save-all-keys-to-env", async () => {
    return environmentManager.saveAllKeysToEnvFile();
  });

  ipcMain.handle("get-auto-start-enabled", async () => {
    try {
      const loginSettings = app.getLoginItemSettings();
      return loginSettings.openAtLogin;
    } catch (error) {
      debugLogger.error("Error getting auto-start status:", error);
      return false;
    }
  });

  ipcMain.handle("set-auto-start-enabled", async (event, enabled) => {
    try {
      app.setLoginItemSettings({
        openAtLogin: enabled,
        openAsHidden: true, // Start minimized to tray
      });
      debugLogger.debug("Auto-start setting updated", { enabled });
      return { success: true };
    } catch (error) {
      debugLogger.error("Error setting auto-start:", error);
      return { success: false, error: error.message };
    }
  });
}

module.exports = registerSettingsHandlers;
