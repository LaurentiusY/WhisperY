const { globalShortcut, BrowserWindow } = require("electron");
const debugLogger = require("./debugLogger");
const { i18nMain } = require("./i18nMain");

// Fallback hotkeys tried when primary hotkey registration fails on startup
const FALLBACK_HOTKEYS = ["F8", "F9", "Control+Shift+Space"];

// Default hotkey for dictation if no saved value exists
const DEFAULT_HOTKEY = "Control+Super";

// Right-side single modifiers are handled by native listeners, not globalShortcut
const RIGHT_SIDE_MODIFIER_PATTERN =
  /^Right(Control|Ctrl|Alt|Option|Shift|Command|Cmd|Super|Meta|Win)$/i;

function isRightSideModifier(hotkey) {
  return RIGHT_SIDE_MODIFIER_PATTERN.test(hotkey);
}

// Modifier-only combos (e.g. "Control+Super") bypass globalShortcut on Windows
// and use the native low-level keyboard hook instead.
const MODIFIER_NAMES = new Set([
  "control",
  "ctrl",
  "alt",
  "option",
  "shift",
  "super",
  "meta",
  "win",
  "command",
  "cmd",
  "commandorcontrol",
  "cmdorctrl",
]);

function isModifierOnlyHotkey(hotkey) {
  if (!hotkey || !hotkey.includes("+")) return false;
  return hotkey.split("+").every((part) => MODIFIER_NAMES.has(part.toLowerCase()));
}

function usesNativeListener(hotkey) {
  return isRightSideModifier(hotkey) || isModifierOnlyHotkey(hotkey);
}

/** Electron's globalShortcut cannot detect key-up and cannot register these hotkeys */
function needsNativeListener(hotkey, activationMode) {
  return Boolean(hotkey) && (activationMode === "push" || usesNativeListener(hotkey));
}

function normalizeToAccelerator(hotkey) {
  return hotkey
    .replace(/\bRight(Command|Cmd)\b/g, "Command")
    .replace(/\bRight(Control|Ctrl)\b/g, "Control")
    .replace(/\bRight(Alt|Option)\b/g, "Alt")
    .replace(/\bRightShift\b/g, "Shift");
}

// Suggested alternative hotkeys when registration fails
const SUGGESTED_HOTKEYS = {
  single: ["F8", "F9", "F10", "Pause", "ScrollLock"],
  compound: ["Control+Super", "Control+Alt", "Control+Shift+Space", "Alt+F7"],
};

class HotkeyManager {
  constructor() {
    this.slots = new Map();
    this.slots.set("dictation", { hotkey: DEFAULT_HOTKEY, callback: null, accelerator: null });
    this.isInitialized = false;
    this.isListeningMode = false;
  }

  // Backward-compatible property accessors
  get currentHotkey() {
    return this.slots.get("dictation")?.hotkey ?? null;
  }

  set currentHotkey(value) {
    const slot = this.slots.get("dictation") || { hotkey: null, callback: null, accelerator: null };
    slot.hotkey = value;
    this.slots.set("dictation", slot);
  }

  get hotkeyCallback() {
    return this.slots.get("dictation")?.callback ?? null;
  }

  set hotkeyCallback(value) {
    const slot = this.slots.get("dictation") || { hotkey: null, callback: null, accelerator: null };
    slot.callback = value;
    this.slots.set("dictation", slot);
  }

  setListeningMode(enabled) {
    this.isListeningMode = enabled;
    debugLogger.log(`[HotkeyManager] Listening mode: ${enabled ? "enabled" : "disabled"}`);
  }

  isInListeningMode() {
    return this.isListeningMode;
  }

  getFailureReason(hotkey) {
    if (globalShortcut.isRegistered(hotkey)) {
      return {
        reason: "already_registered",
        message: i18nMain.t("hotkey.errors.alreadyRegistered", { hotkey }),
        suggestions: this.getSuggestions(hotkey),
      };
    }

    return {
      reason: "registration_failed",
      message: i18nMain.t("hotkey.errors.registrationFailed", { hotkey }),
      suggestions: this.getSuggestions(hotkey),
    };
  }

  getSuggestions(failedHotkey) {
    const isCompound = failedHotkey.includes("+");
    let suggestions = isCompound ? [...SUGGESTED_HOTKEYS.compound] : [...SUGGESTED_HOTKEYS.single];

    if (isCompound) {
      suggestions = ["Control+Super", "Control+Alt", "Control+Shift+K"];
    }

    return suggestions.filter((s) => s !== failedHotkey).slice(0, 3);
  }

  async registerSlot(slotName, hotkey, callback) {
    this.unregisterSlot(slotName);

    const result = this.setupShortcuts(hotkey, callback, slotName);
    if (result.success) {
      const slot = this.slots.get(slotName) || {};
      slot.callback = callback;
      this.slots.set(slotName, slot);
    }
    return result;
  }

  unregisterSlot(slotName) {
    const slot = this.slots.get(slotName);
    if (!slot || !slot.hotkey) return;

    const hk = slot.hotkey;
    if (!usesNativeListener(hk)) {
      const accel = normalizeToAccelerator(hk);
      try {
        globalShortcut.unregister(accel);
      } catch {
        // already unregistered
      }
    }
    slot.hotkey = null;
    slot.accelerator = null;
  }

  setupShortcuts(hotkey = "Control+Super", callback, slotName = "dictation") {
    if (!callback) {
      throw new Error(i18nMain.t("hotkey.errors.callbackRequired"));
    }

    const slot = this.slots.get(slotName) || { hotkey: null, callback: null, accelerator: null };
    this.slots.set(slotName, slot);

    debugLogger.log(`[HotkeyManager] Setting up hotkey: "${hotkey}" for slot "${slotName}"`);
    debugLogger.log(`[HotkeyManager] Current hotkey for slot: "${slot.hotkey}"`);

    const checkAccelerator = normalizeToAccelerator(hotkey);
    if (
      hotkey === slot.hotkey &&
      !usesNativeListener(hotkey) &&
      globalShortcut.isRegistered(checkAccelerator)
    ) {
      debugLogger.log(
        `[HotkeyManager] Hotkey "${hotkey}" is already registered for slot "${slotName}", no change needed`
      );
      return { success: true, hotkey };
    }

    const previousHotkey = slot.hotkey;

    // Unregister the previous hotkey for this slot (skip native-listener-only hotkeys)
    if (previousHotkey && !usesNativeListener(previousHotkey)) {
      const prevAccelerator = normalizeToAccelerator(previousHotkey);
      try {
        debugLogger.log(`[HotkeyManager] Unregistering previous hotkey: "${prevAccelerator}"`);
        globalShortcut.unregister(prevAccelerator);
      } catch (error) {
        debugLogger.warn(
          `[HotkeyManager] Skipping previous hotkey unregister for non-accelerator "${prevAccelerator}": ${error.message}`
        );
      }
    }

    try {
      const conflict = this._findSlotConflict(slotName, hotkey);
      if (conflict) return conflict;

      if (usesNativeListener(hotkey)) {
        slot.hotkey = hotkey;
        slot.accelerator = null;
        debugLogger.log(`[HotkeyManager] "${hotkey}" set - using native listener`);
        return { success: true, hotkey };
      }

      const accelerator = normalizeToAccelerator(hotkey);

      const alreadyRegistered = globalShortcut.isRegistered(accelerator);
      debugLogger.log(
        `[HotkeyManager] Is "${accelerator}" already registered? ${alreadyRegistered}`
      );

      const success = globalShortcut.register(accelerator, callback);
      debugLogger.log(`[HotkeyManager] Registration result for "${hotkey}": ${success}`);

      if (success) {
        slot.hotkey = hotkey;
        slot.accelerator = accelerator;
        debugLogger.log(`[HotkeyManager] Hotkey "${hotkey}" registered successfully`);
        return { success: true, hotkey };
      } else {
        const failureInfo = this.getFailureReason(accelerator);
        debugLogger.error("Failed to register hotkey", { error: hotkey, ...failureInfo }, "hotkey");
        debugLogger.log(`[HotkeyManager] Registration failed:`, failureInfo);

        this._restorePreviousHotkey(previousHotkey, callback);

        let errorMessage = failureInfo.message;
        if (failureInfo.suggestions.length > 0) {
          errorMessage += ` ${i18nMain.t("hotkey.errors.trySuggestions", {
            suggestions: failureInfo.suggestions.join(", "),
          })}`;
        }

        return {
          success: false,
          error: errorMessage,
          reason: failureInfo.reason,
          suggestions: failureInfo.suggestions,
        };
      }
    } catch (error) {
      debugLogger.error("Error setting up shortcuts", { error: error.message }, "hotkey");
      debugLogger.log(`[HotkeyManager] Exception during registration:`, error.message);
      this._restorePreviousHotkey(previousHotkey, callback);
      return { success: false, error: error.message };
    }
  }

  _findSlotConflict(slotName, hotkey) {
    const accelerator = usesNativeListener(hotkey) ? null : normalizeToAccelerator(hotkey);

    for (const [otherSlotName, otherSlot] of this.slots) {
      if (otherSlotName === slotName) continue;
      const match =
        otherSlot.hotkey === hotkey || (accelerator && otherSlot.accelerator === accelerator);
      if (match) {
        debugLogger.warn(
          `[HotkeyManager] Hotkey "${hotkey}" conflicts with slot "${otherSlotName}"`
        );
        return {
          success: false,
          error: i18nMain.t("hotkey.errors.slotConflict", {
            slot: otherSlotName,
            defaultValue: `This hotkey is already used for ${otherSlotName}`,
          }),
          reason: "slot_conflict",
          conflictSlot: otherSlotName,
        };
      }
    }
    return null;
  }

  _restorePreviousHotkey(previousHotkey, callback) {
    if (!previousHotkey || usesNativeListener(previousHotkey)) return;
    const prevAccel = normalizeToAccelerator(previousHotkey);
    try {
      const restored = globalShortcut.register(prevAccel, callback);
      if (restored) {
        debugLogger.log(
          `[HotkeyManager] Restored previous hotkey "${previousHotkey}" after failed registration`
        );
      } else {
        debugLogger.warn(`[HotkeyManager] Could not restore previous hotkey "${previousHotkey}"`);
      }
    } catch (err) {
      debugLogger.warn(
        `[HotkeyManager] Exception restoring previous hotkey "${previousHotkey}": ${err.message}`
      );
    }
  }

  async initializeHotkey(mainWindow, callback) {
    if (!mainWindow || !callback) {
      throw new Error("mainWindow and callback are required");
    }

    this.mainWindow = mainWindow;
    this.hotkeyCallback = callback;

    // Register from env var immediately if available, otherwise wait for page load.
    const envHotkey = process.env.DICTATION_KEY || "";
    if (envHotkey) {
      const result = this.setupShortcuts(envHotkey, callback);
      if (result.success) {
        debugLogger.log(`[HotkeyManager] Hotkey "${envHotkey}" registered from env`);
      } else {
        debugLogger.log(`[HotkeyManager] Env hotkey "${envHotkey}" failed, waiting for page`);
        this.loadSavedHotkeyOrDefault(mainWindow, callback);
      }
    } else {
      const loadHotkey = () => this.loadSavedHotkeyOrDefault(mainWindow, callback);
      if (mainWindow.webContents.isLoading()) {
        mainWindow.webContents.once("did-finish-load", loadHotkey);
      } else {
        loadHotkey();
      }
    }

    this.isInitialized = true;
  }

  async loadSavedHotkeyOrDefault(mainWindow, callback) {
    try {
      // First check file-based storage (environment variable) - more reliable
      let savedHotkey = process.env.DICTATION_KEY || "";

      // Fall back to localStorage if env var is empty
      if (!savedHotkey) {
        try {
          savedHotkey = await mainWindow.webContents.executeJavaScript(`
            localStorage.getItem("dictationKey") || ""
          `);
        } catch (jsErr) {
          debugLogger.log(`[HotkeyManager] executeJavaScript failed: ${jsErr.message}`);
          savedHotkey = "";
        }

        // If we found a hotkey in localStorage but not in env, migrate it to .env file
        if (savedHotkey && savedHotkey.trim() !== "") {
          debugLogger.log(
            `[HotkeyManager] Migrating hotkey "${savedHotkey}" from localStorage to .env`
          );
          await this._persistHotkeyToEnvFile(savedHotkey);
        }
      }

      if (savedHotkey && savedHotkey.trim() !== "") {
        const result = this.setupShortcuts(savedHotkey, callback);
        if (result.success) {
          this.notifyActiveHotkey(savedHotkey);
          debugLogger.log(`[HotkeyManager] Restored saved hotkey: "${savedHotkey}"`);
          return;
        }
        debugLogger.log(`[HotkeyManager] Saved hotkey "${savedHotkey}" failed to register`);
        this.notifyHotkeyFailure(savedHotkey, result);
      }

      const result = this.setupShortcuts(DEFAULT_HOTKEY, callback);
      if (result.success) {
        debugLogger.log(
          `[HotkeyManager] Default hotkey "${DEFAULT_HOTKEY}" registered successfully`
        );
        return;
      }

      debugLogger.log(
        `[HotkeyManager] Default hotkey "${DEFAULT_HOTKEY}" failed, trying fallbacks...`
      );
      for (const fallback of FALLBACK_HOTKEYS) {
        const fallbackResult = this.setupShortcuts(fallback, callback);
        if (fallbackResult.success) {
          debugLogger.log(`[HotkeyManager] Fallback hotkey "${fallback}" registered successfully`);
          // Only persist to .env (for loadSavedHotkeyOrDefault fallback path).
          // Do NOT update localStorage — it holds the user's preferred hotkey so the
          // app retries it on next startup once the conflict is resolved.
          await this._persistHotkeyToEnvFile(fallback);
          this.notifyActiveHotkey(fallback);
          this.notifyHotkeyFallback(DEFAULT_HOTKEY, fallback);
          return;
        }
      }

      debugLogger.log("[HotkeyManager] All hotkey fallbacks failed");
      this.notifyHotkeyFailure(DEFAULT_HOTKEY, result);
    } catch (err) {
      debugLogger.error("Failed to initialize hotkey", { error: err.message }, "hotkey");
    }
  }

  async _persistHotkeyToEnvFile(hotkey) {
    process.env.DICTATION_KEY = hotkey;
    try {
      const EnvironmentManager = require("./environment");
      const envManager = new EnvironmentManager();
      await envManager.saveAllKeysToEnvFile();
      debugLogger.log(`[HotkeyManager] Persisted hotkey "${hotkey}" to .env file`);
    } catch (err) {
      debugLogger.warn("[HotkeyManager] Failed to persist hotkey to .env file:", err.message);
    }
  }

  async saveHotkeyToRenderer(hotkey) {
    // Save via EnvironmentManager (writes to .env file + process.env).
    // This is the authoritative backend store, read by getSavedHotkey() on next startup.
    try {
      const EnvironmentManager = require("./environment");
      const envManager = new EnvironmentManager();
      envManager.saveDictationKey(hotkey);
      debugLogger.log(`[HotkeyManager] Persisted hotkey "${hotkey}" to .env file`);
    } catch (err) {
      debugLogger.warn("[HotkeyManager] Failed to save dictation key to env:", err.message);
    }

    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      try {
        this.mainWindow.webContents.send("setting-updated", { key: "dictationKey", value: hotkey });
        debugLogger.log(`[HotkeyManager] Sent dictationKey update to main window`);
        return true;
      } catch (err) {
        debugLogger.error("[HotkeyManager] Failed to send dictationKey update:", err.message);
        return false;
      }
    } else {
      debugLogger.warn("[HotkeyManager] Main window not available for setting sync");
      return false;
    }
  }

  async getSavedHotkey() {
    // Read localStorage first (user's preferred hotkey), .env as backup.
    // localStorage keeps the preference even after a temporary fallback,
    // so the app retries the preferred hotkey on each startup and only
    // falls back again if the conflict still exists.
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      try {
        const lsKey = await this.mainWindow.webContents.executeJavaScript(
          `localStorage.getItem("dictationKey") || ""`
        );
        if (lsKey && lsKey.trim() !== "") return lsKey;
      } catch (err) {
        debugLogger.log(
          "[HotkeyManager] Failed to read dictationKey from localStorage:",
          err.message
        );
      }
    }

    try {
      const EnvironmentManager = require("./environment");
      const envManager = new EnvironmentManager();
      const envKey = envManager.getDictationKey();
      if (envKey && envKey.trim() !== "") return envKey;
    } catch (err) {
      debugLogger.log("[HotkeyManager] Failed to read dictationKey from .env:", err.message);
    }

    return DEFAULT_HOTKEY;
  }

  notifyActiveHotkey(hotkey) {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send("dictation-key-active", hotkey);
      }
    }
  }

  notifyHotkeyFallback(originalHotkey, fallbackHotkey) {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send("hotkey-fallback-used", {
        original: originalHotkey,
        fallback: fallbackHotkey,
      });
    }
  }

  notifyHotkeyFailure(hotkey, result) {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send("hotkey-registration-failed", {
        hotkey,
        error: result?.error || i18nMain.t("hotkey.errors.registrationFailed", { hotkey }),
        suggestions: result?.suggestions || ["F8", "F9", "Control+Shift+Space"],
      });
    }
  }

  async updateHotkey(hotkey, callback) {
    if (!callback) {
      throw new Error("Callback function is required for hotkey update");
    }

    try {
      const conflict = this._findSlotConflict("dictation", hotkey);
      if (conflict) {
        return { success: false, message: conflict.error, reason: conflict.reason };
      }

      const result = this.setupShortcuts(hotkey, callback);
      if (result.success) {
        const saved = await this.saveHotkeyToRenderer(hotkey);
        if (!saved) {
          debugLogger.warn(
            "[HotkeyManager] Hotkey registered but failed to persist to localStorage"
          );
        }
        return { success: true, message: `Hotkey updated to: ${hotkey}` };
      } else {
        return {
          success: false,
          message: result.error,
          suggestions: result.suggestions,
        };
      }
    } catch (error) {
      debugLogger.error("[HotkeyManager] Failed to update hotkey:", error.message);
      return {
        success: false,
        message: `Failed to update hotkey: ${error.message}`,
      };
    }
  }

  getCurrentHotkey() {
    return this.currentHotkey;
  }

  unregisterAll() {
    for (const slotName of this.slots.keys()) {
      const slot = this.slots.get(slotName);
      if (slot) {
        slot.hotkey = null;
        slot.accelerator = null;
      }
    }
    globalShortcut.unregisterAll();
  }
}

module.exports = HotkeyManager;
module.exports.DEFAULT_HOTKEY = DEFAULT_HOTKEY;
module.exports.usesNativeListener = usesNativeListener;
module.exports.needsNativeListener = needsNativeListener;
