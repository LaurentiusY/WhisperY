import { useTranslation } from "react-i18next";
import McpIntegrationCard from "./McpIntegrationCard";

interface IntegrationsViewProps {
  isPaid: boolean;
  onUpgrade: () => void;
}

export default function IntegrationsView({ isPaid, onUpgrade }: IntegrationsViewProps) {
  const { t } = useTranslation();
  return (
    <div className="px-4 pt-4 pb-6 max-w-2xl mx-auto space-y-4">
      <McpIntegrationCard isPaid={isPaid} onUpgrade={onUpgrade} />
    </div>
  );
}
