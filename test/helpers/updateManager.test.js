const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const UpdateManager = require("../../src/helpers/updateManager");

function setup({ newVersion = "1.2.0", isBusy = () => false, supported = true } = {}) {
  const calls = [];
  const updater = Object.assign(new EventEmitter(), {
    checkForUpdates: async () => {
      calls.push("check");
      return newVersion
        ? { isUpdateAvailable: true, updateInfo: { version: newVersion } }
        : { isUpdateAvailable: false, updateInfo: { version: "1.1.0" } };
    },
    downloadUpdate: async () => {
      calls.push("download");
    },
    quitAndInstall: (...args) => calls.push(["install", ...args]),
  });
  const states = [];
  const manager = new UpdateManager({
    updater: supported ? updater : null,
    currentVersion: "1.1.0",
    isBusy,
    onChange: (state) => states.push(state),
  });
  return { manager, updater, calls, states };
}

const failWith = (message) => async () => {
  throw new Error(message);
};

test("a check that finds a new version offers it without downloading", async () => {
  const { manager, calls } = setup();
  await manager.check();
  assert.equal(manager.getState().status, "available");
  assert.equal(manager.getState().newVersion, "1.2.0");
  assert.deepEqual(calls, ["check"]);
});

test("a check without a new version reports that the app is up to date", async () => {
  const { manager } = setup({ newVersion: null });
  await manager.check();
  assert.equal(manager.getState().status, "idle");
  assert.equal(manager.getState().isUpToDate, true);
});

test("update, restart: downloads with progress, then installs with visible progress and reopens the app", async () => {
  const { manager, updater, calls, states } = setup();
  await manager.check();
  updater.downloadUpdate = async () => {
    updater.emit("download-progress", { percent: 41.7 });
  };
  await manager.download();
  assert.ok(states.some((s) => s.status === "downloading" && s.percent === 41));
  assert.equal(manager.getState().status, "ready");

  manager.install();
  assert.deepEqual(calls.at(-1), ["install", false, true]);
});

test("the window is only notified when the whole percentage changes", async () => {
  const { manager, updater, states } = setup();
  await manager.check();
  updater.downloadUpdate = async () => {
    for (const percent of [10.1, 10.2, 10.9, 11]) updater.emit("download-progress", { percent });
  };
  await manager.download();
  const percents = states.filter((s) => s.status === "downloading").map((s) => s.percent);
  assert.deepEqual(percents, [0, 10, 11]);
});

test("the app does not restart during a dictation", async () => {
  let busy = true;
  const { manager, calls } = setup({ isBusy: () => busy });
  await manager.check();
  await manager.download();

  manager.install();
  assert.equal(manager.getState().error, "busy");
  assert.equal(manager.getState().status, "ready");
  assert.ok(!calls.some((call) => call[0] === "install"));

  busy = false;
  manager.install();
  assert.deepEqual(calls.at(-1), ["install", false, true]);
  assert.equal(manager.getState().error, null);
});

test("nothing is installed before the download is complete", async () => {
  const { manager, calls } = setup();
  await manager.check();
  manager.install();
  assert.deepEqual(calls, ["check"]);
});

test("a failed background check stays silent, a failed manual check is shown", async () => {
  const { manager, updater } = setup();
  updater.checkForUpdates = failWith("offline");
  await manager.check({ isBackground: true });
  assert.equal(manager.getState().error, null);
  await manager.check();
  assert.equal(manager.getState().error, "check");
  assert.equal(manager.getState().isChecking, false);
});

test("a failed background check does not hide an update that was already found", async () => {
  const { manager, updater } = setup();
  await manager.check();
  updater.checkForUpdates = failWith("offline");
  await manager.check({ isBackground: true });
  assert.equal(manager.getState().status, "available");
});

test("a failed download can be tried again", async () => {
  const { manager, updater } = setup();
  await manager.check();
  updater.downloadUpdate = failWith("connection lost");
  await manager.download();
  assert.equal(manager.getState().status, "available");
  assert.equal(manager.getState().error, "download");

  updater.downloadUpdate = async () => {};
  await manager.download();
  assert.equal(manager.getState().status, "ready");
  assert.equal(manager.getState().error, null);
});

test("a second click does not start a second download", async () => {
  const { manager, calls } = setup();
  await manager.check();
  await Promise.all([manager.download(), manager.download()]);
  assert.deepEqual(calls, ["check", "download"]);
});

test("no check runs while a download is active or finished", async () => {
  const { manager, calls } = setup();
  await manager.check();
  const download = manager.download();
  await manager.check({ isBackground: true });
  await download;
  await manager.check({ isBackground: true });
  assert.deepEqual(calls, ["check", "download"]);
});

test("an installer that does not start is reported", async () => {
  const { manager, updater } = setup();
  await manager.check();
  await manager.download();
  updater.quitAndInstall = () => updater.emit("error", new Error("blocked"));
  manager.install();
  assert.equal(manager.getState().error, "install");
  assert.equal(manager.getState().status, "ready");
});

test("a copy that cannot update itself never contacts the server", async () => {
  const { manager, calls } = setup({ supported: false });
  manager.start();
  await manager.check();
  await manager.download();
  manager.install();
  assert.equal(manager.getState().isSupported, false);
  assert.equal(manager.getState().currentVersion, "1.1.0");
  assert.deepEqual(calls, []);
});

test("checks run shortly after startup and then regularly", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const { manager, calls } = setup({ newVersion: null });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  manager.start();
  assert.deepEqual(calls, []);
  t.mock.timers.tick(60 * 1000);
  await settle();
  assert.deepEqual(calls, ["check"]);
  t.mock.timers.tick(24 * 60 * 60 * 1000);
  await settle();
  assert.ok(calls.length >= 2);
});
