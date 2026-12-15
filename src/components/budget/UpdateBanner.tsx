/**
 * Unified Cross-Platform Floating In-App Update Banner (Desktop + Android)
 * Ported from Payroll Pro (in-app-updater-desktop-android skill):
 * - Subscribes to Electron autoUpdater AND Android native AndroidUpdater events
 * - Live progress bar, MB downloaded, speed (KB/s / MB/s), ETA, and Cancel
 * - 1-click "Restart to Update" (Desktop) or "Install Update" (Android FileProvider)
 */
import { useState, useEffect } from "react";
import { Download, RefreshCw, Sparkles, X, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  checkForGithubReleaseUpdate,
  formatBytes,
  formatEta,
  formatSpeed,
  startAndroidApkUpdate,
  type AppUpdateState,
} from "@/lib/release-update";

export function UpdateBanner() {
  const [state, setState] = useState<AppUpdateState | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const isAndroidNative =
    typeof window !== "undefined" && Boolean((window as any).AndroidUpdater?.downloadAndInstall);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const cleanups: (() => void)[] = [];

    // 1. Electron Desktop Updater events
    if (window.electronAPI) {
      const unsubAvail = window.electronAPI.onUpdateAvailable((info: any) => {
        setDismissed(false);
        setState({
          status: "available",
          version: "",
          latestVersion: info?.version || "",
          releaseUrl: "",
          downloadUrl: "",
          downloadPath: "",
          downloadPercent: 0,
          message: `New version v${info?.version || ""} is available — downloading...`,
          restartRequired: false,
        });
      });

      const unsubProg = window.electronAPI.onUpdateProgress((progress: any) => {
        const pct = Math.min(100, Math.max(0, Math.round(progress?.percent || 0)));
        const speed = Number(progress?.bytesPerSecond || 0);
        const transferred = Number(progress?.transferred || 0);
        const total = Number(progress?.total || 0);
        const eta = speed > 0 && total > transferred ? (total - transferred) / speed : null;

        setState((prev) => ({
          status: "downloading",
          version: prev?.version || "",
          latestVersion: prev?.latestVersion || "",
          releaseUrl: prev?.releaseUrl || "",
          downloadUrl: prev?.downloadUrl || "",
          downloadPath: prev?.downloadPath || "",
          downloadPercent: pct,
          downloadedBytes: transferred,
          totalBytes: total,
          speedBytesPerSec: speed,
          etaSeconds: eta,
          message: `Downloading update... ${pct}%`,
          restartRequired: false,
        }));
      });

      const unsubDone = window.electronAPI.onUpdateDownloaded((info: any) => {
        setDismissed(false);
        setState((prev) => ({
          status: "downloaded",
          version: prev?.version || "",
          latestVersion: info?.version || prev?.latestVersion || "",
          releaseUrl: prev?.releaseUrl || "",
          downloadUrl: prev?.downloadUrl || "",
          downloadPath: prev?.downloadPath || "",
          downloadPercent: 100,
          message: `Update v${info?.version || prev?.latestVersion || ""} is ready to install.`,
          restartRequired: true,
        }));
      });

      const unsubErr = window.electronAPI.onUpdateError((err: string) => {
        console.warn("Desktop updater error:", err);
      });

      cleanups.push(unsubAvail, unsubProg, unsubDone, unsubErr);
    }

    // 2. Android Native APK Updater events
    const handleAndroidState = (event: Event) => {
      const detail = (event as CustomEvent<AppUpdateState>).detail;
      if (!detail) return;
      if (detail.status === "idle") {
        setState(null);
        return;
      }
      setDismissed(false);
      setState(detail);
    };
    window.addEventListener("android-app-update-state", handleAndroidState as EventListener);
    cleanups.push(() =>
      window.removeEventListener("android-app-update-state", handleAndroidState as EventListener)
    );

    // 3. Quiet background GitHub Release check on Android native (~4.5s after mount)
    let bgTimer: ReturnType<typeof setTimeout> | null = null;
    if (isAndroidNative) {
      bgTimer = setTimeout(async () => {
        const res = await checkForGithubReleaseUpdate();
        if (res.success && res.updateAvailable && res.assetUrl && res.latestVersion) {
          setDismissed(false);
          setState({
            status: "available",
            version: res.currentVersion,
            latestVersion: res.latestVersion,
            releaseUrl: res.releaseUrl || "",
            downloadUrl: res.assetUrl,
            downloadPath: "",
            downloadPercent: 0,
            message: `Pacific Budget v${res.latestVersion} is available`,
            restartRequired: false,
          });
        }
      }, 4500);
    }

    return () => {
      if (bgTimer) clearTimeout(bgTimer);
      cleanups.forEach((fn) => fn());
    };
  }, [isAndroidNative]);

  if (dismissed || !state || state.status === "idle") return null;

  const telemetryParts = [
    state.downloadedBytes && state.totalBytes
      ? `${formatBytes(state.downloadedBytes)} / ${formatBytes(state.totalBytes)}`
      : "",
    formatSpeed(state.speedBytesPerSec),
    formatEta(state.etaSeconds),
  ].filter(Boolean);

  return (
    <div className="fixed bottom-20 sm:bottom-4 inset-x-3 sm:inset-x-auto sm:right-4 z-50 sm:max-w-sm sm:w-full rounded-2xl border border-primary/30 bg-card/95 backdrop-blur-md shadow-2xl p-3.5 text-card-foreground space-y-2.5">
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0 mt-0.5">
            {state.status === "downloaded" ? (
              <Sparkles className="h-4 w-4 text-emerald-500" />
            ) : state.status === "downloading" ? (
              <Download className="h-4 w-4 animate-bounce" />
            ) : state.status === "error" ? (
              <AlertTriangle className="h-4 w-4 text-rose-500" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-foreground truncate">
              {state.status === "downloaded"
                ? `Update Ready${state.latestVersion ? ` (v${state.latestVersion})` : ""}`
                : state.status === "downloading"
                  ? `Downloading Update · ${state.downloadPercent}%`
                  : state.status === "error"
                    ? "Update Error"
                    : `Update Available${state.latestVersion ? ` (v${state.latestVersion})` : ""}`}
            </p>
            <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
              {state.message}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (state.status === "downloading" && isAndroidNative) {
              (window as any).AndroidUpdater?.cancelDownload?.();
            }
            setDismissed(true);
          }}
          className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer shrink-0"
          title={state.status === "downloading" ? "Cancel download" : "Dismiss"}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {state.status === "downloading" && (
        <div className="space-y-1">
          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-200 rounded-full"
              style={{ width: `${state.downloadPercent}%` }}
            />
          </div>
          {telemetryParts.length > 0 && (
            <p className="text-[10px] font-mono text-muted-foreground text-right">
              {telemetryParts.join(" · ")}
            </p>
          )}
        </div>
      )}

      <div className="flex items-center justify-end gap-2">
        {state.status === "available" && isAndroidNative && state.downloadUrl && (
          <Button
            size="sm"
            onClick={() =>
              startAndroidApkUpdate(state.downloadUrl, state.latestVersion, state.releaseUrl)
            }
            className="h-8 rounded-xl text-xs gap-1.5"
          >
            <Download className="h-3.5 w-3.5" /> Download & Install
          </Button>
        )}

        {state.status === "downloaded" && (
          <Button
            size="sm"
            onClick={() => {
              if (isAndroidNative) {
                (window as any).AndroidUpdater?.installDownloadedApk?.();
              } else {
                window.electronAPI?.restartAndInstall();
              }
            }}
            className="h-8 rounded-xl text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isAndroidNative ? "Install Update" : "Restart to Update"}
          </Button>
        )}

        {state.status === "error" && isAndroidNative && state.downloadUrl && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              startAndroidApkUpdate(state.downloadUrl, state.latestVersion, state.releaseUrl)
            }
            className="h-8 rounded-xl text-xs"
          >
            Retry
          </Button>
        )}
      </div>
    </div>
  );
}
