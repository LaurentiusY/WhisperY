const path = require("path");
const fs = require("fs");

/** @returns {string | null} the path of a program from resources/bin, or null if it is missing */
function resolveNativeHelper(fileName) {
  const candidates = [
    ...(process.resourcesPath ? [path.join(process.resourcesPath, "bin", fileName)] : []),
    path.join(__dirname, "..", "..", "resources", "bin", fileName),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
}

module.exports = { resolveNativeHelper };
