#!/usr/bin/env node
const { buildWindowsHelper } = require("./lib/windows-helper-build");

buildWindowsHelper(
  "windows-paste-helper",
  "Not available. The app will paste with nircmd or PowerShell instead.",
  // The upstream program pastes as soon as it starts, so it cannot take this one's place
  { canDownload: false }
);
