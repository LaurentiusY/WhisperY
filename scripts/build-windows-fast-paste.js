#!/usr/bin/env node
const { buildWindowsHelper } = require("./lib/windows-helper-build");

buildWindowsHelper(
  "windows-fast-paste",
  "Not available. The app will paste with nircmd or PowerShell instead."
);
