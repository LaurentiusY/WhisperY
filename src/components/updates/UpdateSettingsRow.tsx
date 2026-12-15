import { useTranslation } from "react-i18next";
import { RELEASES_URL, useAppUpdate } from "../../hooks/useAppUpdate";
import { Button } from "../ui/button";
import { SettingsRow } from "../ui/SettingsSection";
import UpdateAction from "./UpdateAction";
import { getUpdateError, getUpdateStatus } from "./updateText";

export default function UpdateSettingsRow() {
  const { t } = useTranslation();
  const state = useAppUpdate();
  if (!state) return null;

  const renderAction = () => {
    if (!state.isSupported) {
      return (
        <Button
          variant="outline"
          size="sm"
          onClick={() => window.electronAPI.openExternal(RELEASES_URL)}
        >
          {t("updates.openDownloads")}
        </Button>
      );
    }
    if (state.status !== "idle") return <UpdateAction state={state} />;
    return (
      <Button
        variant="outline"
        size="sm"
        disabled={state.isChecking}
        onClick={() => window.electronAPI.checkForUpdates()}
      >
        {t("updates.check")}
      </Button>
    );
  };

  return (
    <SettingsRow
      label={t("updates.currentVersion", { version: state.currentVersion })}
      description={getUpdateError(state, t) ?? getUpdateStatus(state, t)}
    >
      {renderAction()}
    </SettingsRow>
  );
}
