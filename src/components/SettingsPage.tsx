import { ConfirmDialog, AlertDialog } from "./ui/dialog";
import { useDialogs } from "../hooks/useDialogs";
import { useHotkeyRegistration } from "../hooks/useHotkeyRegistration";
import { useSettings } from "../hooks/useSettings";
import GeneralSection from "./settings/GeneralSection";
import HotkeysSection from "./settings/HotkeysSection";
import SpeechToTextSection from "./settings/SpeechToTextSection";
import SystemSection from "./settings/SystemSection";
import { useAutoStart } from "./settings/useAutoStart";

export type SettingsSectionType = "general" | "hotkeys" | "speechToText" | "system";

interface SettingsPageProps {
  activeSection?: SettingsSectionType;
  onNavigateToSection?: (section: SettingsSectionType) => void;
  initialSubTab?: string;
}

export default function SettingsPage({
  activeSection = "general",
  onNavigateToSection: _onNavigateToSection,
  initialSubTab: _initialSubTab,
}: SettingsPageProps) {
  const {
    confirmDialog,
    alertDialog,
    showConfirmDialog,
    showAlertDialog,
    hideConfirmDialog,
    hideAlertDialog,
  } = useDialogs();

  // Kept here so that they survive a change of the section
  const autoStart = useAutoStart();
  const { setDictationKey } = useSettings();
  const { registerHotkey, isRegistering: isHotkeyRegistering } = useHotkeyRegistration({
    onSuccess: (registeredHotkey) => {
      setDictationKey(registeredHotkey);
    },
    showSuccessToast: false,
    showErrorToast: true,
    showAlert: showAlertDialog,
  });

  return (
    <>
      <ConfirmDialog
        open={confirmDialog.open}
        onOpenChange={(open) => !open && hideConfirmDialog()}
        title={confirmDialog.title}
        description={confirmDialog.description}
        onConfirm={confirmDialog.onConfirm}
        variant={confirmDialog.variant}
        confirmText={confirmDialog.confirmText}
        cancelText={confirmDialog.cancelText}
      />

      <AlertDialog
        open={alertDialog.open}
        onOpenChange={(open) => !open && hideAlertDialog()}
        title={alertDialog.title}
        description={alertDialog.description}
        onOk={() => {}}
      />

      {activeSection === "general" && <GeneralSection autoStart={autoStart} />}
      {activeSection === "hotkeys" && (
        <HotkeysSection registerHotkey={registerHotkey} isHotkeyRegistering={isHotkeyRegistering} />
      )}
      {activeSection === "speechToText" && <SpeechToTextSection />}
      {activeSection === "system" && (
        <SystemSection showConfirmDialog={showConfirmDialog} showAlertDialog={showAlertDialog} />
      )}
    </>
  );
}
