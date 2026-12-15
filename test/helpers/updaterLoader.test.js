const test = require("node:test");
const assert = require("node:assert/strict");
const { canUpdateItself } = require("../../src/helpers/updaterLoader");

const FOLDER = "C:\\Users\\me\\AppData\\Local\\Programs\\whispery";
const installed = {
  platform: "win32",
  isPackaged: true,
  execPath: `${FOLDER}\\WhisperY.exe`,
  exists: (file) => file === `${FOLDER}\\Uninstall WhisperY.exe`,
};

test("an installed copy can update itself", () => {
  assert.equal(canUpdateItself(installed), true);
});

test("the portable version, development runs and other systems cannot", () => {
  assert.equal(canUpdateItself({ ...installed, exists: () => false }), false);
  assert.equal(canUpdateItself({ ...installed, isPackaged: false }), false);
  assert.equal(canUpdateItself({ ...installed, platform: "darwin" }), false);
});
