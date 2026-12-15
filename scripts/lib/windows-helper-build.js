/**
 * Provides a native Windows helper (resources/<name>.c) as resources/bin/<name>.exe.
 *
 * The project's own source is compiled whenever a C compiler is available. Only
 * local builds may fall back to the prebuilt upstream binary. In CI a missing
 * compiler stops the build, so that a release never contains a helper that was
 * not built from this repository.
 */

const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");
const OUTPUT_DIR = path.join(PROJECT_ROOT, "resources", "bin");

/**
 * Decides where the helper comes from.
 * @returns {"up-to-date" | "compiled" | "downloaded" | "missing"}
 */
function obtainHelper({ isCi, isUpToDate, compile, download }) {
  if (!isCi && isUpToDate()) return "up-to-date";
  if (compile()) return "compiled";
  if (isCi) {
    throw new Error("Could not compile the helper. CI builds never download a prebuilt one.");
  }
  return download() ? "downloaded" : "missing";
}

function isNewerThan(output, source) {
  if (!fs.existsSync(output)) return false;
  return fs.statSync(output).mtimeMs >= fs.statSync(source).mtimeMs;
}

function getCompilers(name, source, output) {
  const gccArgs = ["-O2", source, "-o", output, "-luser32", "-lole32"];
  const objectFile = path.join(os.tmpdir(), `${name}.obj`);
  return [
    {
      name: "MSVC",
      executable: "cl",
      // A command string, because cl does not accept quoted /Fe: and /Fo: values as spawn arguments
      command: `cl /O2 /nologo "${source}" /Fe:"${output}" /Fo:"${objectFile}" user32.lib ole32.lib`,
      args: [],
      shell: true,
    },
    { name: "MinGW-w64", executable: "gcc", command: "gcc", args: gccArgs, shell: false },
    { name: "Clang", executable: "clang", command: "clang", args: gccArgs, shell: false },
  ];
}

function compileHelper({ name, source, output, isCi, log }) {
  // GitHub runners also have gcc and clang. Releases must not switch compilers unnoticed.
  const compilers = getCompilers(name, source, output).filter((c) => !isCi || c.name === "MSVC");
  for (const compiler of compilers) {
    if (spawnSync("where", [compiler.executable], { stdio: "ignore" }).status !== 0) {
      log(`${compiler.name} not found`);
      continue;
    }

    const result = spawnSync(compiler.command, compiler.args, {
      stdio: "inherit",
      cwd: PROJECT_ROOT,
      shell: compiler.shell,
    });
    if (result.status === 0 && fs.existsSync(output)) {
      log(`Compiled with ${compiler.name}`);
      return true;
    }
    log(`Compilation with ${compiler.name} failed`);
  }
  return false;
}

function downloadHelper(name, output, log) {
  log("Downloading the prebuilt upstream binary...");
  const script = path.join(__dirname, "..", `download-${name}.js`);
  const result = spawnSync(process.execPath, [script, "--force"], {
    stdio: "inherit",
    cwd: PROJECT_ROOT,
  });
  return result.status === 0 && fs.existsSync(output);
}

/**
 * @param {string} name Base name of the C source and the executable
 * @param {string} missingMessage What the app does without this helper
 * @param {{ canDownload?: boolean }} [options] Whether upstream has a prebuilt version
 */
function buildWindowsHelper(name, missingMessage, { canDownload = true } = {}) {
  if (process.platform !== "win32") return;

  const log = (message) => console.log(`[${name}] ${message}`);
  const source = path.join(PROJECT_ROOT, "resources", `${name}.c`);
  const output = path.join(OUTPUT_DIR, `${name}.exe`);
  const isCi = process.env.CI === "true";

  try {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
    const result = obtainHelper({
      isCi,
      isUpToDate: () => isNewerThan(output, source),
      compile: () => compileHelper({ name, source, output, isCi, log }),
      download: () => canDownload && downloadHelper(name, output, log),
    });
    log(`Result: ${result}`);
    if (result === "missing") {
      console.warn(`[${name}] ${missingMessage}`);
      console.warn(`[${name}] Install Visual Studio Build Tools or MinGW-w64 to compile it.`);
    }
  } catch (error) {
    console.error(`[${name}] ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { buildWindowsHelper, obtainHelper };
