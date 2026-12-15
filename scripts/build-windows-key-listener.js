#!/usr/bin/env node
const { buildWindowsHelper } = require("./lib/windows-helper-build");

buildWindowsHelper(
  "windows-key-listener",
  "Not available. Hold-to-talk and hotkeys made only of modifier keys will not work."
);
