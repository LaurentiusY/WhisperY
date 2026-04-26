import React from "react";
import {
  Home,
  BookOpen,
  Settings,
  HelpCircle,
  Search,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import SupportDropdown from "./ui/SupportDropdown";
import { getCachedPlatform } from "../utils/platform";

const platform = getCachedPlatform();

export type ControlPanelView = "home" | "dictionary";

interface ControlPanelSidebarProps {
  activeView: ControlPanelView;
  onViewChange: (view: ControlPanelView) => void;
  onOpenSettings: () => void;
  onOpenSearch?: () => void;
  updateAction?: React.ReactNode;
}

export default function ControlPanelSidebar({
  activeView,
  onViewChange,
  onOpenSettings,
  onOpenSearch,
  updateAction,
}: ControlPanelSidebarProps) {
  const { t } = useTranslation();

  const navItems: {
    id: ControlPanelView;
    label: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
  }[] = [
    { id: "home", label: t("sidebar.home"), icon: Home },
    { id: "dictionary", label: t("sidebar.dictionary"), icon: BookOpen },
  ];

  return (
    <div
      className="w-40 h-full shrink-0 flex flex-col"
      style={{
        background: "var(--color-card)",
        borderRight: "1px solid var(--color-border)",
        boxShadow: "var(--shadow-1)",
      }}
    >
      {/* Drag region */}
      <div
        className="w-full h-10 shrink-0"
        style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
      />

      {/* Search bar */}
      {onOpenSearch && (
        <div className="px-2 pt-1 pb-2">
          <SearchButton platform={platform} onClick={onOpenSearch} label={t("commandSearch.shortPlaceholder")} />
        </div>
      )}

      {/* Nav items */}
      <nav className="flex flex-col gap-0.5 px-2 pb-2">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <NavButton
              key={item.id}
              isActive={isActive}
              onClick={() => onViewChange(item.id)}
              icon={<Icon size={15} />}
              label={item.label}
            />
          );
        })}
      </nav>

      <div className="flex-1" />

      {/* Bottom actions */}
      <div className="px-2 pb-3 flex flex-col gap-0.5">
        {updateAction && (
          <div
            className="px-1 pb-1"
            style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          >
            {updateAction}
          </div>
        )}

        <NavButton
          onClick={onOpenSettings}
          isActive={false}
          icon={<Settings size={15} />}
          label={t("sidebar.settings")}
          aria-label={t("sidebar.settings")}
        />

        <SupportDropdown
          trigger={
            <NavButton
              isActive={false}
              icon={<HelpCircle size={15} />}
              label={t("sidebar.support")}
              aria-label={t("sidebar.support")}
            />
          }
        />
      </div>
    </div>
  );
}

/* ── Sub-components ── */

function NavButton({
  isActive,
  onClick,
  icon,
  label,
  ...rest
}: {
  isActive: boolean;
  onClick?: () => void;
  icon: React.ReactNode;
  label: string;
  "aria-label"?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`group relative flex items-center gap-2.5 w-full h-8 px-2.5 rounded-md outline-none transition-colors duration-150 text-left${isActive ? " nav-active" : ""}`}
      style={
        isActive
          ? undefined
          : { background: "transparent", color: "var(--ink-3)" }
      }
      onMouseEnter={(e) => {
        if (!isActive)
          (e.currentTarget as HTMLElement).style.background = "var(--color-surface-3)";
      }}
      onMouseLeave={(e) => {
        if (!isActive)
          (e.currentTarget as HTMLElement).style.background = "transparent";
      }}
      {...rest}
    >
      <span
        className="shrink-0 transition-colors duration-150"
        style={isActive ? undefined : { color: "var(--ink-3)" }}
      >
        {icon}
      </span>
      <span
        className="text-xs transition-colors duration-150"
        style={isActive ? { fontWeight: 600 } : { color: "var(--ink-3)", fontWeight: 400 }}
      >
        {label}
      </span>
    </button>
  );
}

function SearchButton({
  platform,
  onClick,
  label,
}: {
  platform: string;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className="group flex items-center w-full h-7 px-2.5 rounded-md gap-2 outline-none transition-colors duration-150"
      style={{
        border: "1px solid var(--color-border)",
        background: "transparent",
        color: "var(--ink-4)",
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.background = "var(--color-surface-3)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.background = "transparent";
      }}
    >
      <Search size={11} className="shrink-0" style={{ color: "var(--ink-4)" }} />
      <span className="flex-1 text-[11px] text-left" style={{ color: "var(--ink-4)" }}>
        {label}
      </span>
      <div className="flex items-center gap-0.5 shrink-0">
        <Kbd>{platform === "darwin" ? "⌘" : "Ctrl"}</Kbd>
        <Kbd>K</Kbd>
      </div>
    </button>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd
      className="text-[10px] px-1 py-px rounded font-mono leading-tight"
      style={{
        border: "1px solid var(--color-border)",
        background: "var(--color-surface-1)",
        color: "var(--ink-4)",
      }}
    >
      {children}
    </kbd>
  );
}
