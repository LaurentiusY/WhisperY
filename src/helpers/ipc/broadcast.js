const { BrowserWindow } = require("electron");

function broadcastToWindows(channel, payload) {
  const windows = BrowserWindow.getAllWindows();
  windows.forEach((win) => {
    if (!win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  });
}

module.exports = { broadcastToWindows };
