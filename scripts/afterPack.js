// electron-builder hook: runs on the assembled app before the installer is made.

const fs = require("fs");
const path = require("path");

// Compiles shaders for WebGPU, which WhisperY does not use
const UNUSED_FILES = ["dxcompiler.dll", "dxil.dll"];

exports.default = async ({ appOutDir }) => {
  await Promise.all(
    UNUSED_FILES.map((name) => fs.promises.rm(path.join(appOutDir, name), { force: true }))
  );
};
