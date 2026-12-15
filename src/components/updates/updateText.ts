import type { TFunction } from "i18next";
import type { AppUpdateState } from "../../types/electron";

const ERROR_KEYS: Record<NonNullable<AppUpdateState["error"]>, string> = {
  check: "updates.errors.check",
  download: "updates.errors.download",
  install: "updates.errors.install",
  busy: "updates.errors.busy",
};

export function getUpdateError(state: AppUpdateState, t: TFunction): string | null {
  return state.error ? t(ERROR_KEYS[state.error]) : null;
}

export function getUpdateStatus(state: AppUpdateState, t: TFunction): string {
  if (!state.isSupported) return t("updates.notSupported");
  if (state.status === "available") return t("updates.available", { version: state.newVersion });
  if (state.status === "downloading") return t("updates.downloading", { percent: state.percent });
  if (state.status === "ready") return t("updates.ready", { version: state.newVersion });
  if (state.isChecking) return t("updates.checking");
  return state.isUpToDate ? t("updates.upToDate") : t("updates.automatic");
}
