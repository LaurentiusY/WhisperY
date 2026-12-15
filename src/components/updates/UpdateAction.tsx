import { useTranslation } from "react-i18next";
import { Button } from "../ui/button";
import type { AppUpdateState } from "../../types/electron";

interface UpdateActionProps {
  state: AppUpdateState;
  className?: string;
}

/** The one thing to do next for a found update: download, wait or restart. */
export default function UpdateAction({ state, className }: UpdateActionProps) {
  const { t } = useTranslation();

  if (state.status === "available") {
    return (
      <Button size="sm" className={className} onClick={() => window.electronAPI.downloadUpdate()}>
        {t("updates.update")}
      </Button>
    );
  }

  if (state.status === "ready") {
    return (
      <Button size="sm" className={className} onClick={() => window.electronAPI.installUpdate()}>
        {t("updates.restart")}
      </Button>
    );
  }

  if (state.status === "downloading") {
    return (
      <div
        role="progressbar"
        aria-label={t("updates.downloading", { percent: state.percent })}
        aria-valuenow={state.percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className={`h-1.5 min-w-24 rounded-full bg-muted overflow-hidden ${className ?? ""}`}
      >
        <div
          className="h-full w-full origin-left bg-primary transition-transform duration-200 ease-out"
          style={{ transform: `scaleX(${state.percent / 100})` }}
        />
      </div>
    );
  }

  return null;
}
