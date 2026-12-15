import { Globe, Check, Monitor } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { useBudget, budgetActions } from "@/lib/budget-store";
import { SUPPORTED_LANGUAGES, SYSTEM_LANGUAGE_OPTION, resolveEffectiveLanguage, getLanguageOption, t } from "@/lib/i18n";
import { useState, useEffect } from "react";
import { toast } from "sonner";

interface LanguageSelectorProps {
  variant?: "titlebar" | "header";
}

export function LanguageSelector({ variant = "header" }: LanguageSelectorProps) {
  const currentLang = useBudget((s) => s.appLanguage || "system");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleCloseOthers = (e: Event) => {
      const customEv = e as CustomEvent<{ id?: string }>;
      if (customEv.detail?.id !== "language-selector") {
        setOpen(false);
      }
    };
    window.addEventListener("pb-close-header-menus", handleCloseOthers);
    return () => window.removeEventListener("pb-close-header-menus", handleCloseOthers);
  }, []);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      window.dispatchEvent(new CustomEvent("pb-close-header-menus", { detail: { id: "language-selector" } }));
    }
  };

  const isSystemSelected = currentLang === "system";

  return (
    <DropdownMenu open={open} onOpenChange={handleOpenChange}>
      <DropdownMenuTrigger asChild>
        {variant === "titlebar" ? (
          <button
            title="App Language"
            aria-label="Select Language"
            onPointerDown={() => window.dispatchEvent(new CustomEvent("pb-close-header-menus", { detail: { id: "language-selector" } }))}
            className="titlebar-btn group flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
            style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          >
            <Globe className="h-3.5 w-3.5 group-hover:text-foreground transition-colors" />
          </button>
        ) : (
          <button
            aria-label="Select Language"
            title="Select App Language"
            onPointerDown={() => window.dispatchEvent(new CustomEvent("pb-close-header-menus", { detail: { id: "language-selector" } }))}
            className="h-9 w-9 rounded-full bg-secondary/70 text-secondary-foreground hover:bg-secondary/90 border border-secondary flex items-center justify-center transition-all cursor-pointer active:scale-95"
          >
            <Globe className="h-4 w-4" strokeWidth={2} />
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 z-[99999]">
        <DropdownMenuLabel className="text-xs font-bold text-muted-foreground uppercase tracking-wider px-3 py-1.5">
          Select Language
        </DropdownMenuLabel>

        {/* System Language Option */}
        <DropdownMenuItem
          onClick={() => {
            if (currentLang !== "system") {
              budgetActions.setAppLanguage("system");
              const effectiveLang = resolveEffectiveLanguage("system");
              const effectiveOption = getLanguageOption(effectiveLang);
              toast.success(`Language set to System Default (${effectiveOption.nativeName})`);
            }
          }}
          className={`flex items-center justify-between px-3 py-2 text-xs font-semibold cursor-pointer rounded-lg mx-1 my-0.5 transition-colors ${
            isSystemSelected ? "bg-primary/15 text-primary font-bold" : "hover:bg-accent"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-base leading-none select-none">🌐</span>
            <div className="flex flex-col min-w-0">
              <span className="truncate text-foreground font-semibold">System Default</span>
              <span className="text-[10px] text-muted-foreground">Auto-detect from OS</span>
            </div>
          </div>
          {isSystemSelected && <Check className="h-4 w-4 text-primary shrink-0 ml-2" />}
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        {SUPPORTED_LANGUAGES.map((lang) => {
          const isSelected = !isSystemSelected && (currentLang === lang.code || currentLang.startsWith(lang.code.slice(0, 2)));
          return (
            <DropdownMenuItem
              key={lang.code}
              onClick={() => {
                if (currentLang !== lang.code) {
                  budgetActions.setAppLanguage(lang.code);
                  toast.success(`Language set to ${lang.nativeName}`);
                }
              }}
              className="flex items-center justify-between px-3 py-2 text-xs font-medium cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-base leading-none select-none">{lang.flag}</span>
                <span className="truncate text-foreground font-semibold">{lang.nativeName}</span>
                <span className="text-[10px] text-muted-foreground">({lang.name})</span>
              </div>
              {isSelected && <Check className="h-4 w-4 text-primary shrink-0 ml-2" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
