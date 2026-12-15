/// <reference path="./electron.d.ts" />
import { useState, useEffect } from "react";
import { Cloud, CloudOff, RefreshCw, CheckCircle2, HelpCircle } from "lucide-react";
import { useBudget } from "@/lib/budget-store";
import { t } from "@/lib/i18n";
import { toast } from "sonner";

const isElectron = !!window.electronAPI?.isElectron;

function timeAgo(isoString: string | null): string {
  if (!isoString) return "Never synced";
  const diff = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
  if (diff < 5) return "Just now";
  if (diff < 60) return `${diff} seconds ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)} minute${Math.floor(diff / 60) !== 1 ? "s" : ""} ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} hour${Math.floor(diff / 3600) !== 1 ? "s" : ""} ago`;
  return `${Math.floor(diff / 86400)} day${Math.floor(diff / 86400) !== 1 ? "s" : ""} ago`;
}

export function StatusBar({ syncState }: { syncState?: "idle" | "syncing" | "done" | "err" }) {
  const cloud = useBudget((s) => s.cloud);
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const [appVersion, setAppVersion] = useState("1.1.4");
  const [lastSyncLabel, setLastSyncLabel] = useState("Never synced");
  const [online, setOnline] = useState(navigator.onLine);
  const [isCheckingForUpdates, setIsCheckingForUpdates] = useState(false);

  useEffect(() => {
    if (isElectron) {
      window.electronAPI!.getAppVersion().then((v) => setAppVersion(v));
    }
  }, []);

  // Update "X minutes ago" label every 30 seconds
  useEffect(() => {
    const update = () => setLastSyncLabel(timeAgo(cloud.lastSyncAt));
    update();
    const interval = setInterval(update, 30_000);
    return () => clearInterval(interval);
  }, [cloud.lastSyncAt]);

  // Online/offline listener
  useEffect(() => {
    const handler = () => setOnline(navigator.onLine);
    window.addEventListener("online", handler);
    window.addEventListener("offline", handler);
    return () => {
      window.removeEventListener("online", handler);
      window.removeEventListener("offline", handler);
    };
  }, []);

  if (!isElectron) return null;

  const isSynced = !!cloud.lastSyncAt;
  const isSyncing = syncState === "syncing";
  const hasSyncErr = syncState === "err";

  return (
    <footer className="electron-statusbar fixed bottom-0 left-0 right-0 z-[9999] flex items-center justify-between h-[28px] px-4 select-none border-t border-border">
      {/* Left: Sync status */}
      <div className="flex items-center gap-4 text-[11px]">
        {/* Cloud sync badge */}
        <div className="flex items-center gap-1.5">
          {isSyncing ? (
            <RefreshCw className="h-3 w-3 text-blue-600 dark:text-blue-400 animate-spin" />
          ) : hasSyncErr ? (
            <CloudOff className="h-3 w-3 text-red-600 dark:text-red-400" />
          ) : isSynced ? (
            <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Cloud className="h-3 w-3 text-muted-foreground" />
          )}
          <span
            className={
              hasSyncErr
                ? "text-red-600 dark:text-red-400"
                : isSyncing
                ? "text-blue-600 dark:text-blue-400"
                : isSynced
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-muted-foreground"
            }
          >
            {isSyncing
              ? t("status.syncing", appLanguage)
              : hasSyncErr
              ? t("status.syncFailed", appLanguage)
              : isSynced
              ? t("status.cloudSyncActive", appLanguage)
              : t("status.notConnected", appLanguage)}
          </span>
        </div>

        {/* Separator */}
        <span className="text-border">|</span>

        {/* Last update */}
        <div className="flex items-center gap-1 text-muted-foreground">
          <span>{t("status.lastUpdate", appLanguage)}</span>
          <span className="text-foreground/80">{lastSyncLabel}</span>
        </div>

        {/* Offline badge */}
        {!online && (
          <>
            <span className="text-border">|</span>
            <span className="text-amber-600 dark:text-amber-400">{t("status.offline", appLanguage)}</span>
          </>
        )}
      </div>

      {/* Right: Version + Updates + Support */}
      <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
        <span>v{appVersion} stable</span>
        <button
          onClick={() => window.dispatchEvent(new CustomEvent("pb-open-update-dialog"))}
          className="hover:underline transition-colors cursor-pointer text-[11px] text-primary font-semibold flex items-center gap-1"
        >
          {t("status.checkForUpdates", appLanguage)}
        </button>
        <span className="text-border">|</span>
        <button
          onClick={() => window.open("mailto:support@pacificbudget.app", "_blank")}
          className="flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer"
        >
          <HelpCircle className="h-3 w-3" />
          <span>{t("status.support", appLanguage)}</span>
        </button>
      </div>
    </footer>
  );
}
