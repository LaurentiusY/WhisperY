const { ipcMain } = require("electron");

/** Window buttons, size, position and visibility */
function registerWindowHandlers({ windowManager }) {
  ipcMain.handle("window-minimize", () => {
    if (windowManager.controlPanelWindow) {
      windowManager.controlPanelWindow.minimize();
    }
  });

  ipcMain.handle("window-maximize", () => {
    if (windowManager.controlPanelWindow) {
      if (windowManager.controlPanelWindow.isMaximized()) {
        windowManager.controlPanelWindow.unmaximize();
      } else {
        windowManager.controlPanelWindow.maximize();
      }
    }
  });

  ipcMain.handle("window-close", () => {
    if (windowManager.controlPanelWindow) {
      windowManager.controlPanelWindow.close();
    }
  });

  ipcMain.handle("window-is-maximized", () => {
    if (windowManager.controlPanelWindow) {
      return windowManager.controlPanelWindow.isMaximized();
    }
    return false;
  });

  ipcMain.handle("hide-window", () => {
    windowManager.hideDictationPanel();
  });

  ipcMain.handle("show-dictation-panel", () => {
    windowManager.showDictationPanel();
  });

  ipcMain.handle("resize-main-window", (event, sizeKey) => {
    return windowManager.resizeMainWindow(sizeKey);
  });

  ipcMain.handle("start-window-drag", async (event) => {
    return await windowManager.startWindowDrag();
  });

  ipcMain.handle("stop-window-drag", async (event) => {
    return await windowManager.stopWindowDrag();
  });
}

module.exports = registerWindowHandlers;
