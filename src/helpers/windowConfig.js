const path = require("path");

const WINDOW_SIZES = {
  BASE: { width: 96, height: 96 },
  WITH_MENU: { width: 240, height: 280 },
  WITH_TOAST: { width: 400, height: 500 },
  EXPANDED: { width: 400, height: 500 },
};

// Main dictation window configuration
const MAIN_WINDOW_CONFIG = {
  width: WINDOW_SIZES.BASE.width,
  height: WINDOW_SIZES.BASE.height,
  title: "Voice Recorder",
  webPreferences: {
    preload: path.join(__dirname, "..", "..", "preload.js"),
    nodeIntegration: false,
    contextIsolation: true,
    sandbox: true,
  },
  frame: false,
  alwaysOnTop: true,
  resizable: false,
  transparent: true,
  show: false,
  skipTaskbar: true,
  focusable: true,
  fullScreenable: false,
  hasShadow: false,
};

// Control panel window configuration
const CONTROL_PANEL_CONFIG = {
  width: 640,
  height: 720,
  minWidth: 520,
  minHeight: 480,
  backgroundColor: "#FCFCFC",
  webPreferences: {
    preload: path.join(__dirname, "..", "..", "preload.js"),
    nodeIntegration: false,
    contextIsolation: true,
    // sandbox: false is required because the preload script bridges IPC
    // between the renderer and main process.
    sandbox: false,
    spellcheck: false,
    backgroundThrottling: false,
  },
  title: "Control Panel",
  resizable: true,
  show: false,
  frame: false,
  transparent: false,
  minimizable: true,
  maximizable: false,
  closable: true,
  fullscreenable: true,
  skipTaskbar: false,
  alwaysOnTop: false,
};

class WindowPositionUtil {
  static getMainWindowPosition(display, customSize = null, position = "bottom-right") {
    const { width, height } = customSize || WINDOW_SIZES.BASE;
    const MARGIN = 4;
    const workArea = display.workArea || display.bounds;

    let x, y;
    if (position === "bottom-left") {
      x = workArea.x + MARGIN;
      y = Math.max(0, workArea.y + workArea.height - height - MARGIN);
    } else if (position === "center") {
      x = Math.round(workArea.x + (workArea.width - width) / 2);
      y = Math.max(0, workArea.y + workArea.height - height - MARGIN);
    } else {
      // bottom-right (default)
      x = Math.max(0, workArea.x + workArea.width - width - MARGIN);
      y = Math.max(0, workArea.y + workArea.height - height - MARGIN);
    }

    return { x, y, width, height };
  }

  static setupAlwaysOnTop(window) {
    window.setAlwaysOnTop(true, "pop-up-menu");
  }
}

module.exports = {
  MAIN_WINDOW_CONFIG,
  CONTROL_PANEL_CONFIG,
  WINDOW_SIZES,
  WindowPositionUtil,
};
