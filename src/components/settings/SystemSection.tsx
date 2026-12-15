import { useTranslation } from "react-i18next";
import { Button } from "../ui/button";
import { SettingsRow } from "../ui/SettingsSection";
import DeveloperSection from "../DeveloperSection";
import UpdateSettingsRow from "../updates/UpdateSettingsRow";
import type { useDialogs } from "../../hooks/useDialogs";
import { SectionHeader, SettingsPanel, SettingsPanelRow } from "./SettingsLayout";

type Dialogs = ReturnType<typeof useDialogs>;

interface SystemSectionProps {
  showConfirmDialog: Dialogs["showConfirmDialog"];
  showAlertDialog: Dialogs["showAlertDialog"];
}

export default function SystemSection({ showConfirmDialog, showAlertDialog }: SystemSectionProps) {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <div>
        <SectionHeader title={t("updates.title")} />
        <SettingsPanel>
          <SettingsPanelRow>
            <UpdateSettingsRow />
          </SettingsPanelRow>
        </SettingsPanel>
      </div>

      {/* Developer Tools */}
      <div className="border-t border-border/40 pt-6">
        <DeveloperSection />
      </div>

      {/* Data Management */}
      <div className="border-t border-border/40 pt-6">
        <SectionHeader
          title={t("settingsPage.developer.dataManagementTitle")}
          description={t("settingsPage.developer.dataManagementDescription")}
        />

        <div className="space-y-4">
          <SettingsPanel>
            <SettingsPanelRow>
              <SettingsRow
                label={t("settingsPage.developer.resetAppData")}
                description={t("settingsPage.developer.resetAppDataDescription")}
              >
                <Button
                  onClick={() => {
                    showConfirmDialog({
                      title: t("settingsPage.developer.resetAll.title"),
                      description: t("settingsPage.developer.resetAll.description"),
                      onConfirm: async () => {
                        try {
                          await window.electronAPI?.cleanupApp();
                          showAlertDialog({
                            title: t("settingsPage.developer.resetAll.successTitle"),
                            description: t("settingsPage.developer.resetAll.successDescription"),
                          });
                          setTimeout(() => {
                            window.location.reload();
                          }, 1000);
                        } catch {
                          showAlertDialog({
                            title: t("settingsPage.developer.resetAll.failedTitle"),
                            description: t("settingsPage.developer.resetAll.failedDescription"),
                          });
                        }
                      },
                      variant: "destructive",
                      confirmText: t("settingsPage.developer.resetAll.confirmText"),
                    });
                  }}
                  variant="outline"
                  size="sm"
                  className="text-destructive border-destructive/30 hover:bg-destructive/10 hover:border-destructive"
                >
                  {t("common.reset")}
                </Button>
              </SettingsRow>
            </SettingsPanelRow>
          </SettingsPanel>
        </div>
      </div>
    </div>
  );
}
