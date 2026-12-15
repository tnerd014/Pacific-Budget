import { Wallet, Lock, Landmark, Cloud, Sparkles, Monitor, Globe, HelpCircle, RotateCcw } from "lucide-react";
import { t } from "./i18n";

export const SETTINGS_TABS = [
  { value: "budgets", label: "Budgets", icon: Wallet },
  { value: "categories", label: "Categories", icon: Wallet },
  { value: "security", label: "Security", icon: Lock },
  { value: "sources", label: "Sources", icon: Landmark },
  { value: "cloud", label: "Sync", icon: Cloud },
  { value: "ai", label: "AI", icon: Sparkles },
  { value: "display", label: "Display", icon: Monitor },
  { value: "language", label: "Language", icon: Globe },
  { value: "help", label: "Help & FAQ", icon: HelpCircle },
  { value: "reset", label: "Reset", icon: RotateCcw },
] as const;

export function getSettingsTabLabel(value: string, langCode: string = "en-US"): string {
  const map: Record<string, string> = {
    budgets: "settings.tabBudgets",
    categories: "settings.tabCategories",
    security: "settings.tabSecurity",
    sources: "settings.tabSources",
    cloud: "settings.tabSync",
    ai: "settings.tabAi",
    display: "settings.tabDisplay",
    language: "settings.tabLanguage",
    help: "settings.tabHelp",
    reset: "settings.tabReset",
  };
  const key = map[value];
  if (!key) {
    const found = SETTINGS_TABS.find((t) => t.value === value);
    return found ? found.label : value;
  }
  return t(key, langCode);
}
