/**
 * Dedicated Check for Updates Dialog (Desktop Windows + Android Native APK + Web)
 * Gives users a clear modal with current/latest version, manual Check Now,
 * live download telemetry (%, MB, speed, ETA, Cancel), and 1-click Install / Restart.
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  RefreshCw,
  Download,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  X,
} from "lucide-react";
import {
  checkForGithubReleaseUpdate,
  DEFAULT_APP_VERSION,
  formatBytes,
  formatEta,
  formatSpeed,
  getRuntimeAppVersion,
  GITHUB_REPO,
  startAndroidApkUpdate,
  type AppUpdateState,
} from "@/lib/release-update";

export function UpdateCheckDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const isElectron = typeof window !== "undefined" && Boolean((window as any).electronAPI?.isElectron);
  const isAndroidNative =
    typeof window !== "undefined" && Boolean((window as any).AndroidUpdater?.downloadAndInstall);

  const [currentVersion, setCurrentVersion] = useState(DEFAULT_APP_VERSION);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState<
    "idle" | "up-to-date" | "available" | "downloading" | "downloaded" | "error"
  >("idle");
  const [latestVersion, setLatestVersion] = useState("");
  const [releaseUrl, setReleaseUrl] = useState(`https://github.com/${GITHUB_REPO}/releases`);
  const [downloadUrl, setDownloadUrl] = useState("");
  const [message, setMessage] = useState("Click Check Now to query the latest stable release.");
  const [progress, setProgress] = useState<{
    percent: number;
    downloadedBytes?: number;
    totalBytes?: number;
    speedBytesPerSec?: number;
    etaSeconds?: number | null;
  }>({ percent: 0 });

  const runCheck = async () => {
    setChecking(true);
    setMessage("Checking GitHub Releases...");
    try {
      const cur = await getRuntimeAppVersion(DEFAULT_APP_VERSION);
      setCurrentVersion(cur);

      if (isElectron && window.electronAPI?.checkForUpdates) {
        window.electronAPI.checkForUpdates().catch(() => {});
      }

      const res = await checkForGithubReleaseUpdate(cur);
      if (!res.success) {
        setStatus("error");
        setMessage(res.error || "Could not reach GitHub Releases.");
        return;
      }

      setLatestVersion(res.latestVersion || cur);
      if (res.releaseUrl) setReleaseUrl(res.releaseUrl);
      if (res.assetUrl) setDownloadUrl(res.assetUrl);

      if (res.updateAvailable && res.latestVersion) {
        setStatus("available");
        setMessage(`Pacific Budget v${res.latestVersion} is ready to download.`);
      } else {
        setStatus("up-to-date");
        setMessage(`You are running the latest stable version (v${cur}).`);
      }
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void runCheck();
  }, [open]);

  // Listen to live Desktop & Android download telemetry while dialog is open
  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const cleanups: (() => void)[] = [];

    if (window.electronAPI) {
      cleanups.push(
        window.electronAPI.onUpdateProgress((p: any) => {
          const pct = Math.min(100, Math.max(0, Math.round(p?.percent || 0)));
          const speed = Number(p?.bytesPerSecond || 0);
          const transferred = Number(p?.transferred || 0);
          const total = Number(p?.total || 0);
          setStatus("downloading");
          setProgress({
            percent: pct,
            downloadedBytes: transferred,
            totalBytes: total,
            speedBytesPerSec: speed,
            etaSeconds: speed > 0 && total > transferred ? (total - transferred) / speed : null,
          });
          setMessage(`Downloading desktop installer... ${pct}%`);
        }),
        window.electronAPI.onUpdateDownloaded((info: any) => {
          setStatus("downloaded");
          if (info?.version) setLatestVersion(info.version);
          setProgress({ percent: 100 });
          setMessage("Update downloaded. Click Restart to Update to apply.");
        })
      );
    }

    const onAndroidState = (ev: Event) => {
      const d = (ev as CustomEvent<AppUpdateState>).detail;
      if (!d) return;
      if (d.status === "downloading") {
        setStatus("downloading");
        setProgress({
          percent: d.downloadPercent,
          downloadedBytes: d.downloadedBytes,
          totalBytes: d.totalBytes,
          speedBytesPerSec: d.speedBytesPerSec,
          etaSeconds: d.etaSeconds,
        });
        setMessage(d.message || `Downloading APK... ${d.downloadPercent}%`);
      } else if (d.status === "downloaded") {
        setStatus("downloaded");
        setProgress({ percent: 100 });
        setMessage(d.message || "APK downloaded. Tap Install Update to apply.");
      } else if (d.status === "error") {
        setStatus("error");
        setMessage(d.message || "Download failed.");
      }
    };
    window.addEventListener("android-app-update-state", onAndroidState as EventListener);
    cleanups.push(() =>
      window.removeEventListener("android-app-update-state", onAndroidState as EventListener)
    );

    return () => cleanups.forEach((fn) => fn());
  }, [open]);

  const telemetry = [
    progress.downloadedBytes && progress.totalBytes
      ? `${formatBytes(progress.downloadedBytes)} / ${formatBytes(progress.totalBytes)}`
      : "",
    formatSpeed(progress.speedBytesPerSec),
    formatEta(progress.etaSeconds),
  ].filter(Boolean);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md rounded-2xl p-5 space-y-4">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            Software Updates
          </DialogTitle>
        </DialogHeader>

        {/* Version Comparison Card */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-border/70 bg-muted/30 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Installed
            </p>
            <p className="text-lg font-extrabold text-foreground mt-0.5">v{currentVersion}</p>
          </div>
          <div className="rounded-xl border border-border/70 bg-muted/30 p-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Latest Release
            </p>
            <p className="text-lg font-extrabold text-primary mt-0.5">
              {latestVersion ? `v${latestVersion}` : checking ? "Checking..." : "—"}
            </p>
          </div>
        </div>

        {/* Status Panel */}
        <div className="rounded-xl border border-border/70 bg-card p-3.5 space-y-2.5">
          <div className="flex items-start gap-2.5">
            {checking || status === "downloading" ? (
              <RefreshCw className="h-4 w-4 text-primary animate-spin mt-0.5 shrink-0" />
            ) : status === "up-to-date" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
            ) : status === "error" ? (
              <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400 mt-0.5 shrink-0" />
            ) : (
              <Sparkles className="h-4 w-4 text-primary mt-0.5 shrink-0" />
            )}
            <p className="text-xs text-foreground leading-relaxed">{message}</p>
          </div>

          {status === "downloading" && (
            <div className="space-y-1.5">
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-primary transition-[width] duration-200 rounded-full"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground">
                <span>{progress.percent}%</span>
                <span>{telemetry.join(" · ")}</span>
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <a
            href={releaseUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Release Notes <ExternalLink className="h-3 w-3" />
          </a>

          <div className="flex items-center gap-2">
            {status === "downloading" && isAndroidNative && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  (window as any).AndroidUpdater?.cancelDownload?.();
                  setStatus("available");
                }}
                className="rounded-xl gap-1 text-xs"
              >
                <X className="h-3.5 w-3.5" /> Cancel
              </Button>
            )}

            {status === "available" && downloadUrl && (
              <Button
                size="sm"
                onClick={() => {
                  if (isAndroidNative) {
                    startAndroidApkUpdate(downloadUrl, latestVersion, releaseUrl);
                  } else if (isElectron && window.electronAPI?.checkForUpdates) {
                    window.electronAPI.checkForUpdates();
                  } else {
                    window.open(downloadUrl, "_blank");
                  }
                }}
                className="rounded-xl gap-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" /> Download & Install
              </Button>
            )}

            {status === "downloaded" && (
              <Button
                size="sm"
                onClick={() => {
                  if (isAndroidNative) {
                    (window as any).AndroidUpdater?.installDownloadedApk?.();
                  } else {
                    window.electronAPI?.restartAndInstall();
                  }
                }}
                className="rounded-xl gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {isAndroidNative ? "Install Update" : "Restart to Update"}
              </Button>
            )}

            <Button
              size="sm"
              variant={status === "available" || status === "downloaded" ? "outline" : "default"}
              disabled={checking || status === "downloading"}
              onClick={runCheck}
              className="rounded-xl gap-1.5 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
              Check Now
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
