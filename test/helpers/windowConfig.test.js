const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("no window turns off the browser's web security", () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/helpers/windowConfig.js"), "utf8");
  assert.doesNotMatch(source, /webSecurity\s*:/);
});
