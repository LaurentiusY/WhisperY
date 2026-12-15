const FIRST_CHECK_DELAY_MS = 10 * 1000;
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

/**
 * Keeps track of one update from "found" to "ready to install".
 *
 * The state lives in the main process because the control panel may not exist.
 * Nothing is downloaded or installed unless the user asks for it.
 *
 * status: "idle" | "available" | "downloading" | "ready"
 * error:  null | "check" | "download" | "install" | "busy"
 */
class UpdateManager {
  /**
   * @param {object} options
   * @param {object | null} options.updater electron-updater's autoUpdater, or null if this copy cannot update itself
   * @param {string} options.currentVersion
   * @param {() => boolean} options.isBusy True while a dictation is running
   * @param {(state: object) => void} options.onChange
   * @param {{ warn: Function }} [options.logger]
   */
  constructor({ updater, currentVersion, isBusy, onChange, logger }) {
    this.updater = updater;
    this.isBusy = isBusy;
    this.onChange = onChange;
    this.logger = logger;
    this.state = {
      isSupported: Boolean(updater),
      currentVersion,
      status: "idle",
      newVersion: null,
      percent: 0,
      isChecking: false,
      isUpToDate: false,
      error: null,
    };

    updater?.on("download-progress", ({ percent }) => this._setPercent(percent));
    // Failed checks and downloads also reject their promise. Only an installer
    // that does not start is reported through this event alone.
    updater?.on("error", (error) => {
      if (this.state.status === "ready") this._fail("install", error);
    });
  }

  start() {
    if (!this.updater) return;
    const checkInBackground = () => this.check({ isBackground: true });
    setTimeout(checkInBackground, FIRST_CHECK_DELAY_MS);
    setInterval(checkInBackground, CHECK_INTERVAL_MS);
  }

  getState() {
    return this.state;
  }

  async check({ isBackground = false } = {}) {
    const { isChecking, status } = this.state;
    if (!this.updater || isChecking || status === "downloading" || status === "ready") return;

    this._update({ isChecking: true, error: null });
    try {
      const result = await this.updater.checkForUpdates();
      const isAvailable = Boolean(result?.isUpdateAvailable);
      this._update({
        isChecking: false,
        isUpToDate: !isAvailable,
        status: isAvailable ? "available" : "idle",
        newVersion: isAvailable ? result.updateInfo.version : null,
      });
    } catch (error) {
      this._fail(isBackground ? null : "check", error, { isChecking: false });
    }
  }

  async download() {
    if (!this.updater || this.state.isChecking || this.state.status !== "available") return;

    this._update({ status: "downloading", percent: 0, error: null });
    try {
      await this.updater.downloadUpdate();
      this._update({ status: "ready", percent: 100 });
    } catch (error) {
      this._fail("download", error, { status: "available" });
    }
  }

  install() {
    if (!this.updater || this.state.status !== "ready") return;
    if (this.isBusy()) {
      this._update({ error: "busy" });
      return;
    }

    this._update({ error: null });
    // Installing takes up to half a minute. The one-click installer asks nothing, but its
    // small progress window shows that the app has not crashed.
    const isSilent = false;
    const reopenAfterwards = true;
    this.updater.quitAndInstall(isSilent, reopenAfterwards);
  }

  _setPercent(value) {
    const percent = Math.floor(value);
    if (this.state.status === "downloading" && percent !== this.state.percent) {
      this._update({ percent });
    }
  }

  _fail(code, error, changes = {}) {
    this.logger?.warn("Update failed", { step: code ?? "background check", error: error?.message });
    this._update({ ...changes, error: code });
  }

  _update(changes) {
    this.state = { ...this.state, ...changes };
    this.onChange(this.state);
  }
}

module.exports = UpdateManager;
