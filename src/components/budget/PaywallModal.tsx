import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Sparkles, CheckCircle2, Lock, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { getProPrice, purchaseProTier } from "@/lib/billing";
import { useWorkspaces } from "@/lib/workspace-store";
import { useBudget } from "@/lib/budget-store";
import { t } from "@/lib/i18n";
import { toast } from "sonner";
import { Capacitor } from "@capacitor/core";

interface PaywallModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRestoreClick?: () => void;
}

export function PaywallModal({ open, onOpenChange, onRestoreClick }: PaywallModalProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [proPrice, setProPrice] = useState<string | null>(null);

  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const setIsPro = useWorkspaces((s) => s.setIsPro);
  const isNative = Capacitor.isNativePlatform();

  useEffect(() => {
    if (!open || !isNative) return;
    let cancelled = false;
    void getProPrice().then((price) => {
      if (!cancelled) setProPrice(price);
    });
    return () => {
      cancelled = true;
    };
  }, [open, isNative]);

  const handleUpgrade = async () => {
    setIsLoading(true);
    try {
      const result = await purchaseProTier();
      if (result.isPro) {
        setIsPro(true, result.licenseKey);
        toast.success("Welcome to Pro! Unlimited workspaces unlocked.");
        onOpenChange(false);
      } else {
        toast.error("Purchase was cancelled or failed.");
      }
    } catch (error: any) {
      toast.error(error.message || "In-app purchases are handled via the mobile app store.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleRestoreAppStore = async () => {
    setIsLoading(true);
    try {
      const { restorePurchases } = await import("@/lib/billing");
      const result = await restorePurchases();
      if (result.isPro) {
        setIsPro(true, result.licenseKey);
        toast.success("App Store purchase restored! Pro unlocked.");
        onOpenChange(false);
      } else {
        toast.info("No active Pro purchase found for this Apple ID / Google Play account.");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to restore App Store purchases.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="!left-0 !translate-x-0 !bottom-0 !top-auto !translate-y-0 !rounded-b-none !rounded-t-[32px] w-full max-w-none sm:!left-[50%] sm:!translate-x-[-50%] sm:!bottom-auto sm:!top-[50%] sm:!translate-y-[-50%] sm:!rounded-2xl sm:w-[calc(100vw-2rem)] sm:max-w-[420px] max-h-[95dvh] sm:max-h-[85vh] overflow-y-auto p-5 sm:p-6 border-0 shadow-2xl [&>button]:hidden sm:[&>button]:flex">
        <div className="mx-auto mt-[-4px] mb-3 h-1 w-10 rounded-full bg-muted/60 sm:hidden shrink-0" />

        <DialogHeader className="flex flex-col items-center text-center space-y-2 pt-1">
          <div className="h-11 w-11 bg-primary/10 rounded-full flex items-center justify-center text-primary">
            <Sparkles className="h-5 w-5" />
          </div>
          <DialogTitle className="text-xl font-extrabold tracking-tight text-foreground">
            {t("paywall.title", appLanguage)}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {t("paywall.subtitle", appLanguage)}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 my-2">
          <div className="rounded-xl border bg-card p-3.5 space-y-2.5">
            <div className="flex items-center justify-between mb-1">
              <h3 className="font-semibold text-xs text-muted-foreground uppercase tracking-wider">
                {t("paywall.proFeatures", appLanguage)}
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                {proPrice ? `${t("paywall.payOnce", appLanguage)} · ${proPrice}` : t("paywall.payOnce", appLanguage)}
              </span>
            </div>
            <ul className="space-y-2 text-xs">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <span>
                  <strong>{t("paywall.unlimitedWorkspacesTitle", appLanguage)}</strong>{t("paywall.unlimitedWorkspacesDesc", appLanguage)}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <span>
                  <strong>{t("paywall.crossPlatformTitle", appLanguage)}</strong>{t("paywall.crossPlatformDesc", appLanguage)}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <span>
                  <strong>{t("paywall.offlineSyncTitle", appLanguage)}</strong>{t("paywall.offlineSyncDesc", appLanguage)}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <span>
                  <strong>{t("paywall.noMarkupTitle", appLanguage)}</strong>{t("paywall.noMarkupDesc", appLanguage)}
                </span>
              </li>
            </ul>
          </div>

          <DialogFooter className="flex flex-col gap-2 pt-1">
            <Button
              disabled={isLoading}
              onClick={handleUpgrade}
              className="w-full h-11 text-sm font-semibold bg-primary hover:bg-primary/90 text-primary-foreground shadow-lg shadow-primary/20"
            >
              {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Lock className="mr-2 h-4 w-4" />}
              {t("paywall.unlockBtn", appLanguage)}
            </Button>
            {isNative && (
              <button
                type="button"
                onClick={handleRestoreAppStore}
                disabled={isLoading}
                className="text-xs text-center text-muted-foreground hover:text-primary transition-colors py-1 font-medium"
              >
                Restore App Store Purchase
              </button>
            )}
            {onRestoreClick && !isNative && (
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  setTimeout(onRestoreClick, 300);
                }}
                className="text-xs text-center text-muted-foreground hover:text-primary transition-colors py-1 font-medium"
              >
                Already have Pro on mobile? Restore via Cloud Sync
              </button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="w-full h-8 text-xs text-muted-foreground"
              disabled={isLoading}
            >
              {t("paywall.maybeLater", appLanguage)}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
