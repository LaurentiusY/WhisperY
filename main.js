const { app, globalShortcut, dialog, ipcMain } = require("electron");
const path = require("path");
const tls = require("tls");
require("dotenv").config({ path: path.join(__dirname, ".env") });

// Extend Node's TLS trust with the OS store so ws and https.get see corporate
// CAs that Chromium already trusts.
try {
  const currentCAs = tls.getCACertificates();
  const systemCAs = tls.getCACertificates("system");
  if (systemCAs?.length) {
    tls.setDefaultCACertificates([...currentCAs, ...systemCAs]);
  }
} catch (err) {
  require("./src/helpers/debugLogger").warn("System CA merge failed; using existing CA list", {
    error: err?.message,
  });
}

const VALID_CHANNELS = new Set(["development", "staging", "production"]);
const BASE_WINDOWS_APP_ID = "com.laurentiusy.whispery";

function isElectronBinaryExec() {
  return process.execPath.toLowerCase().endsWith("\\electron.exe");
}

function inferDefaultChannel() {
  if (process.env.NODE_ENV === "development" || process.defaultApp || isElectronBinaryExec()) {
    return "development";
  }
  return "production";
}

function resolveAppChannel() {
  const rawChannel = (process.env.OPENWHISPR_CHANNEL || process.env.VITE_OPENWHISPR_CHANNEL || "")
    .trim()
    .toLowerCase();

  if (VALID_CHANNELS.has(rawChannel)) {
    return rawChannel;
  }

  return inferDefaultChannel();
}

const APP_CHANNEL = resolveAppChannel();
process.env.OPENWHISPR_CHANNEL = APP_CHANNEL;

function configureChannelUserDataPath() {
  if (APP_CHANNEL === "production") {
    return;
  }

  const isolatedPath = path.join(app.getPath("appData"), `WhisperY-${APP_CHANNEL}`);
  app.setPath("userData", isolatedPath);
}

configureChannelUserDataPath();

// Load userData .env (contains DICTATION_KEY, API keys, etc.) early — before
// hotkey registration, which needs DICTATION_KEY before the renderer loads.
require("dotenv").config({
  path: path.join(app.getPath("userData"), ".env"),
  override: false,
});

// Group all windows under single taskbar entry on Windows
const windowsAppId =
  APP_CHANNEL === "production" ? BASE_WINDOWS_APP_ID : `${BASE_WINDOWS_APP_ID}.${APP_CHANNEL}`;
app.setAppUserModelId(windowsAppId);

// The windows are small and simple. Drawing them with the GPU takes more than 100 MB of
// memory, looks the same and is not faster.
app.disableHardwareAcceleration();

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.exit(0);
}

const isLiveWindow = (window) => window && !window.isDestroyed();

// Add global error handling for uncaught exceptions
process.on("uncaughtException", (error) => {
  console.error("Uncaught Exception:", error);
  // Don't exit the process for EPIPE errors as they're harmless
  if (error.code === "EPIPE") {
    return;
  }
  // For other errors, log and continue
  console.error("Error stack:", error.stack);
});

process.on("unhandledRejection", (reason, promise) => {
  console.error("Unhandled Rejection at:", promise, "reason:", reason);
});

// Import helper module classes (but don't instantiate yet - wait for app.whenReady())
const EnvironmentManager = require("./src/helpers/environment");
const WindowManager = require("./src/helpers/windowManager");
const DatabaseManager = require("./src/helpers/database");
const ClipboardManager = require("./src/helpers/clipboard");
const TrayManager = require("./src/helpers/tray");
const IPCHandlers = require("./src/helpers/ipcHandlers");
const UpdateManager = require("./src/helpers/updateManager");
const { loadUpdater } = require("./src/helpers/updaterLoader");

const WindowsKeyManager = require("./src/helpers/windowsKeyManager");
const { i18nMain, changeLanguage } = require("./src/helpers/i18nMain");

// Manager instances - initialized after app.whenReady()
let debugLogger = null;
let environmentManager = null;
let windowManager = null;
let hotkeyManager = null;
let databaseManager = null;
let clipboardManager = null;
let trayManager = null;
let windowsKeyManager = null;
let updateManager = null;
let isDictationActive = false;

// Phase 1: Initialize managers + IPC handlers before window content loads
function initializeCoreManagers() {
  debugLogger = require("./src/helpers/debugLogger");
  debugLogger.ensureFileLogging();

  environmentManager = new EnvironmentManager();
  const uiLanguage = environmentManager.getUiLanguage();
  process.env.UI_LANGUAGE = uiLanguage;
  changeLanguage(uiLanguage);
  debugLogger.refreshLogLevel();

  windowManager = new WindowManager();
  hotkeyManager = windowManager.hotkeyManager;
  databaseManager = new DatabaseManager();
  clipboardManager = new ClipboardManager();
  windowsKeyManager = new WindowsKeyManager();
  updateManager = new UpdateManager({
    updater: loadUpdater(app, debugLogger),
    currentVersion: app.getVersion(),
    isBusy: () =>
      isDictationActive &&
      isLiveWindow(windowManager.mainWindow) &&
      !windowManager.mainWindow.webContents.isCrashed(),
    onChange: (state) => {
      if (isLiveWindow(windowManager.controlPanelWindow)) {
        windowManager.controlPanelWindow.webContents.send("update-state-changed", state);
      }
    },
    logger: debugLogger,
  });
  // IPC handlers must be registered before window content loads
  new IPCHandlers({
    environmentManager,
    databaseManager,
    clipboardManager,
    windowManager,
    windowsKeyManager,
    updateManager,
    getTrayManager: () => trayManager,
  });
}

// Phase 2: Non-critical setup after windows are visible
function initializeDeferredManagers() {
  clipboardManager.windowsPasteHelper.start();
  trayManager = new TrayManager();
}

// Main application startup
async function startApp() {
  // Phase 1: Core managers + IPC handlers before windows
  initializeCoreManagers();

  windowManager.setActivationModeCache(environmentManager.getActivationMode());
  windowManager.setFloatingIconAutoHide(environmentManager.getFloatingIconAutoHide());
  windowManager.setPanelStartPosition(environmentManager.getPanelStartPosition());

  ipcMain.on("dictation-active-changed", (_event, isActive) => {
    isDictationActive = Boolean(isActive);
  });

  ipcMain.on("activation-mode-changed", (_event, mode) => {
    windowManager.setActivationModeCache(mode);
    environmentManager.saveActivationMode(mode);
  });

  ipcMain.on("floating-icon-auto-hide-changed", (_event, enabled) => {
    windowManager.setFloatingIconAutoHide(enabled);
    environmentManager.saveFloatingIconAutoHide(enabled);
    // Relay to the floating icon window so it can react immediately
    if (windowManager.mainWindow && !windowManager.mainWindow.isDestroyed()) {
      windowManager.mainWindow.webContents.send("floating-icon-auto-hide-changed", enabled);
    }
  });

  ipcMain.on("start-minimized-changed", (_event, enabled) => {
    if (debugLogger) debugLogger.info("Start minimized changed", { enabled });
    environmentManager.saveStartMinimized(enabled);
  });

  ipcMain.on("panel-start-position-changed", (_event, position) => {
    windowManager.setPanelStartPosition(position);
    environmentManager.savePanelStartPosition(position);
  });

  // In development, wait for Vite dev server to be ready
  if (process.env.NODE_ENV === "development") {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  // Create windows in parallel so both Chromium instances load simultaneously
  const startMinimized = environmentManager.getStartMinimized();
  if (debugLogger) debugLogger.info("Start minimized", { enabled: startMinimized });
  if (!startMinimized) {
    await Promise.all([windowManager.createMainWindow(), windowManager.createControlPanelWindow()]);
  } else {
    await windowManager.createMainWindow();
  }

  // Phase 2: Initialize remaining managers after windows are visible
  initializeDeferredManagers();
  updateManager.start();

  trayManager.setWindows(windowManager.mainWindow, windowManager.controlPanelWindow);
  trayManager.setWindowManager(windowManager);
  trayManager.setCreateControlPanelCallback(() => windowManager.createControlPanelWindow());
  await trayManager.createTray();

  debugLogger.debug("[Push-to-Talk] Windows Push-to-Talk setup starting");

  const { needsNativeListener } = require("./src/helpers/hotkeyManager");

  windowsKeyManager.on("key-down", (_key) => {
    if (!isLiveWindow(windowManager.mainWindow)) return;

    const activationMode = windowManager.getActivationMode();
    if (activationMode === "push") {
      windowManager.startWindowsPushToTalk();
    } else if (activationMode === "tap") {
      windowManager.sendToggleDictation();
    }
  });

  windowsKeyManager.on("key-up", () => {
    if (windowManager.winPushState?.active) {
      windowManager.handleWindowsPushKeyUp();
    } else if (isLiveWindow(windowManager.mainWindow)) {
      const activationMode = windowManager.getActivationMode();
      if (activationMode === "push") {
        windowManager.handleWindowsPushKeyUp();
      }
    }
  });

  windowsKeyManager.on("error", (error) => {
    debugLogger.warn("[Push-to-Talk] Windows key listener error", { error: error.message });
  });

  windowsKeyManager.on("unavailable", () => {
    debugLogger.debug(
      "[Push-to-Talk] Windows key listener not available - falling back to toggle mode"
    );
  });

  windowsKeyManager.on("ready", () => {
    debugLogger.debug("[Push-to-Talk] WindowsKeyManager is ready and listening");
  });

  const startWindowsKeyListener = () => {
    if (!isLiveWindow(windowManager.mainWindow)) return;
    const activationMode = windowManager.getActivationMode();
    const currentHotkey = hotkeyManager.getCurrentHotkey();

    if (needsNativeListener(currentHotkey, activationMode)) {
      windowsKeyManager.start(currentHotkey);
    }
  };

  const STARTUP_DELAY_MS = 3000;
  setTimeout(startWindowsKeyListener, STARTUP_DELAY_MS);

  ipcMain.on("activation-mode-changed", (_event, mode) => {
    windowManager.resetWindowsPushState();
    const currentHotkey = hotkeyManager.getCurrentHotkey();
    if (needsNativeListener(currentHotkey, mode)) {
      windowsKeyManager.start(currentHotkey);
    } else {
      windowsKeyManager.stop();
    }
  });

  ipcMain.on("hotkey-changed", (_event, hotkey) => {
    if (!isLiveWindow(windowManager.mainWindow)) return;
    windowManager.resetWindowsPushState();
    const activationMode = windowManager.getActivationMode();
    windowsKeyManager.stop();
    if (needsNativeListener(hotkey, activationMode)) {
      windowsKeyManager.start(hotkey);
    }
  });
}

// App event handlers
if (gotSingleInstanceLock) {
  app.on("second-instance", async () => {
    await app.whenReady();
    if (!windowManager) {
      return;
    }

    if (isLiveWindow(windowManager.controlPanelWindow)) {
      if (windowManager.controlPanelWindow.isMinimized()) {
        windowManager.controlPanelWindow.restore();
      }
      windowManager.controlPanelWindow.show();
      windowManager.controlPanelWindow.focus();
      if (windowManager.controlPanelWindow.webContents.isCrashed()) {
        windowManager.loadControlPanel();
      }
    } else {
      windowManager.createControlPanelWindow();
    }

    if (isLiveWindow(windowManager.mainWindow)) {
      windowManager.enforceMainWindowOnTop();
    } else {
      windowManager.createMainWindow();
    }
  });

  app
    .whenReady()
    .then(startApp)
    .catch((error) => {
      console.error("Failed to start app:", error);
      dialog.showErrorBox(
        i18nMain.t("startup.error.title"),
        i18nMain.t("startup.error.message", { error: error.message })
      );
      app.exit(1);
    });

  app.on("window-all-closed", () => app.quit());

  app.on("browser-window-focus", (event, window) => {
    // Only apply always-on-top to the dictation window, not the control panel
    if (windowManager && isLiveWindow(windowManager.mainWindow)) {
      // Check if the focused window is the dictation window
      if (window === windowManager.mainWindow) {
        windowManager.enforceMainWindowOnTop();
      }
    }

    // Control panel doesn't need any special handling on focus
    // It should behave like a normal window
  });

  app.on("will-quit", () => {
    if (hotkeyManager) {
      hotkeyManager.unregisterAll();
    } else {
      globalShortcut.unregisterAll();
    }
    if (windowsKeyManager) {
      windowsKeyManager.stop();
    }
    clipboardManager?.windowsPasteHelper.stop();
  });
}
