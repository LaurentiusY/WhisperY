import { Globe, ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ColorScheme } from "../../utils/modelPickerStyles";
import { createExternalLinkHandler } from "../../utils/externalLinks";

export interface ModelCardOption {
  value: string;
  label: string;
  description?: string;
  specUrl?: string;
  icon?: string;
  invertInDark?: boolean;
  recommended?: boolean;
}

interface ModelCardListProps {
  models: ModelCardOption[];
  selectedModel: string;
  onModelSelect: (modelId: string) => void;
  colorScheme?: ColorScheme;
  className?: string;
}

const COLOR_CONFIG: Record<
  ColorScheme,
  {
    selected: string;
    default: string;
  }
> = {
  purple: {
    selected:
      "border-primary/30 bg-primary/8 dark:bg-primary/6 dark:border-primary/20 shadow-[0_0_0_1px_oklch(0.62_0.22_260/0.12),0_0_10px_-3px_oklch(0.62_0.22_260/0.18)]",
    default:
      "border-border bg-surface-1 hover:border-border-hover hover:bg-muted dark:border-white/5 dark:bg-white/3 dark:hover:border-white/20 dark:hover:bg-white/8",
  },
  blue: {
    selected:
      "border-primary/30 bg-primary/10 dark:bg-primary/6 shadow-[0_0_0_1px_oklch(0.62_0.22_260/0.15),0_0_12px_-3px_oklch(0.62_0.22_260/0.2)]",
    default:
      "border-border bg-surface-1 hover:border-border-hover hover:bg-muted dark:border-white/5 dark:bg-white/3 dark:hover:border-white/20 dark:hover:bg-white/8",
  },
};

export default function ModelCardList({
  models,
  selectedModel,
  onModelSelect,
  colorScheme = "purple",
  className = "",
}: ModelCardListProps) {
  const { t } = useTranslation();
  const styles = COLOR_CONFIG[colorScheme];

  if (models.length === 0) {
    return <p className="text-sm text-muted-foreground py-2">No models available</p>;
  }

  return (
    <div className={`space-y-0.5 ${className}`}>
      {models.map((model) => {
        const isSelected = selectedModel === model.value;

        return (
          <div
            key={model.value}
            onClick={() => onModelSelect(model.value)}
            className={`relative w-full p-2 rounded-md border text-left transition-colors duration-200 overflow-hidden cursor-pointer ${
              isSelected ? styles.selected : styles.default
            }`}
          >
            <div className="flex items-center gap-1.5">
              {/* Status dot with LED glow */}
              <div
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isSelected
                    ? "bg-primary shadow-[0_0_6px_oklch(0.62_0.22_260/0.6)]"
                    : "bg-muted-foreground/30"
                }`}
              />

              {/* Icon */}
              {model.icon ? (
                <img
                  src={model.icon}
                  alt=""
                  className={`w-3.5 h-3.5 shrink-0 ${model.invertInDark ? "icon-monochrome" : ""}`}
                  aria-hidden="true"
                />
              ) : (
                <Globe className="w-3.5 h-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}

              {/* Model info - inline */}
              <span className="text-sm font-semibold text-foreground truncate tracking-tight">
                {model.label}
              </span>
              {model.description && (
                <span className="text-xs text-muted-foreground/50 tabular-nums shrink-0">
                  {model.description}
                </span>
              )}
              {model.specUrl && (
                <a
                  href={model.specUrl}
                  onClick={createExternalLinkHandler(model.specUrl)}
                  className="inline-flex items-center gap-0.5 text-xs text-primary/60 hover:text-primary transition-colors shrink-0"
                >
                  {t("models.learnMore")}
                  <ExternalLink size={9} />
                </a>
              )}

              {/* Recommended badge */}
              {model.recommended && (
                <span className="text-xs font-medium text-primary px-1.5 py-0.5 bg-primary/10 rounded-sm shrink-0">
                  Recommended
                </span>
              )}

              <div className="ml-auto flex items-center gap-1.5 shrink-0">
                {/* Selected/Active badge */}
                {isSelected && (
                  <span className="text-xs font-medium text-primary px-2 py-0.5 bg-primary/10 rounded-sm">
                    {t("common.active")}
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
