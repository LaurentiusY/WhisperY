import { useTranslation } from "react-i18next";
import { useAppUpdate } from "../../hooks/useAppUpdate";
import UpdateAction from "./UpdateAction";
import { getUpdateError, getUpdateStatus } from "./updateText";

/** Sidebar notice. Takes no space unless there is an update. */
export default function UpdateCard() {
  const { t } = useTranslation();
  const state = useAppUpdate();

  if (!state || state.status === "idle") return null;
  const error = getUpdateError(state, t);

  return (
    <section
      aria-label={t("updates.title")}
      className="mx-2 mb-2 rounded-md border border-border bg-surface-1 p-2.5 space-y-2"
    >
      <p className="text-xs font-medium leading-snug text-foreground">
        {getUpdateStatus(state, t)}
      </p>
      <UpdateAction state={state} className="w-full" />
      {error && (
        <p role="alert" className="text-[11px] leading-snug text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
