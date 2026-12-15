const { ipcMain, globalShortcut } = require("electron");
const debugLogger = require("../debugLogger");
const { usesNativeListener, needsNativeListener } = require("../hotkeyManager");

/** Registering hotkeys, and capturing a new one */
function registerHotkeyHandlers({ windowManager, windowsKeyManager }) {
  ipcMain.handle("update-hotkey", async (event, hotkey) => {
    return await windowManager.updateHotkey(hotkey);
  });

  ipcMain.handle("set-hotkey-listening-mode", async (event, enabled, newHotkey = null) => {
    windowManager.setHotkeyListeningMode(enabled);
    const hotkeyManager = windowManager.hotkeyManager;

    // When exiting capture mode with a new hotkey, use that to avoid reading stale state
    const effectiveHotkey = !enabled && newHotkey ? newHotkey : hotkeyManager.getCurrentHotkey();

    if (enabled) {
      // Entering capture mode — unregister ALL slots so none intercept keypresses.
      const allSlots = hotkeyManager.slots;
      for (const [slot, info] of allSlots) {
        if (!info?.hotkey) continue;

        if (!usesNativeListener(info.hotkey)) {
          debugLogger.log(
            `[IPC] Unregistering globalShortcut "${info.hotkey}" (slot "${slot}") for capture mode`
          );
          try {
            globalShortcut.unregister(info.hotkey);
          } catch {}
        }
      }

      // On Windows, stop the Windows key listener
      if (windowsKeyManager) {
        debugLogger.log("[IPC] Stopping Windows key listener for hotkey capture mode");
        windowsKeyManager.stop();
      }
    } else {
      // Exiting capture mode - re-register globalShortcut if not already registered
      if (
        effectiveHotkey &&
        !usesNativeListener(effectiveHotkey) &&
        !globalShortcut.isRegistered(effectiveHotkey)
      ) {
        debugLogger.log(
          `[IPC] Re-registering globalShortcut "${effectiveHotkey}" after capture mode`
        );
        const callback = windowManager.createHotkeyCallback();
        const registered = globalShortcut.register(effectiveHotkey, callback);
        if (!registered) {
          debugLogger.warn(
            `[IPC] Failed to re-register globalShortcut "${effectiveHotkey}" after capture mode`
          );
        }
      }

      if (windowsKeyManager) {
        const activationMode = windowManager.getActivationMode();
        debugLogger.log(
          `[IPC] Exiting hotkey capture mode, activationMode="${activationMode}", hotkey="${effectiveHotkey}"`
        );
        if (needsNativeListener(effectiveHotkey, activationMode)) {
          debugLogger.log(`[IPC] Restarting Windows key listener for hotkey: ${effectiveHotkey}`);
          windowsKeyManager.start(effectiveHotkey);
        } else {
          windowsKeyManager.stop();
        }
      }

      // Re-register other slots that were unregistered on capture enter
      for (const [slot, info] of hotkeyManager.slots) {
        if (slot === "dictation" || slot === "cancel" || !info?.hotkey || !info?.callback) continue;
        debugLogger.log(
          `[IPC] Re-registering slot "${slot}" ("${info.hotkey}") after capture mode`
        );
        await hotkeyManager.registerSlot(slot, info.hotkey, info.callback).catch((err) => {
          debugLogger.warn(`[IPC] Failed to re-register slot "${slot}":`, err.message);
        });
      }
    }

    return { success: true };
  });

  ipcMain.handle("register-cancel-hotkey", async (event, key) => {
    const hotkeyManager = windowManager.hotkeyManager;
    const mainWindow = windowManager.mainWindow;
    return hotkeyManager.registerSlot("cancel", key, () => {
      mainWindow?.webContents?.send("cancel-hotkey-pressed");
    });
  });

  ipcMain.handle("unregister-cancel-hotkey", async () => {
    windowManager.hotkeyManager.unregisterSlot("cancel");
    return { success: true };
  });

  ipcMain.handle("get-active-dictation-key", async () => {
    return windowManager?.hotkeyManager?.currentHotkey ?? null;
  });
}

module.exports = registerHotkeyHandlers;
