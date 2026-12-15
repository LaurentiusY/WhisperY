const fs = require("node:fs");
const path = require("node:path");
const { registerHooks } = require("node:module");
const { fileURLToPath, pathToFileURL } = require("node:url");

const SETTINGS_STUB =
  "data:text/javascript,export const getSettings = () => globalThis.testSettings;";

/**
 * Lets tests import renderer code, which Vite bundles and whose imports therefore
 * have no file extensions. Settings come from globalThis.testSettings.
 */
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith("stores/settingsStore")) {
      return { url: SETTINGS_STUB, shortCircuit: true };
    }
    if (specifier.startsWith(".") && !path.extname(specifier) && context.parentURL) {
      const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
      const file = [".ts", ".js"].map((ext) => base + ext).find(fs.existsSync);
      if (file) return nextResolve(pathToFileURL(file).href, context);
    }
    return nextResolve(specifier, context);
  },
});
