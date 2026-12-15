const test = require("node:test");
const assert = require("node:assert/strict");
const { canUpdateItself } = require("../../src/helpers/updaterLoader");

const FOLDER = "C:\\Users\\me\\AppData\\Local\\Programs\\whispery";
const installed = {
  isPackaged: true,
  execPath: `${FOLDER}\\WhisperY.exe`,
  exists: (file) => file === `${FOLDER}\\Uninstall WhisperY.exe`,
};

test("an installed copy can update itself", () => {
  assert.equal(canUpdateItself(installed), true);
});

test("the portable version and development runs cannot", () => {
  assert.equal(canUpdateItself({ ...installed, exists: () => false }), false);
  assert.equal(canUpdateItself({ ...installed, isPackaged: false }), false);
});
