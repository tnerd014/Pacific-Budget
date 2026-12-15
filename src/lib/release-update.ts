/**
 * Shared Cross-Platform Release Checker & Download Telemetry
 * Ported from Payroll Pro (in-app-updater-desktop-android skill) for gbenga2292/webify-it.
 */

export const GITHUB_REPO = "tnerd014/Pacific-Budget";
export const DEFAULT_APP_VERSION = "2.0.0";

export interface AppUpdateState {
  status: "idle" | "available" | "downloading" | "downloaded" | "error";
  version: string;
  latestVersion: string;
  releaseUrl: string;
  downloadUrl: string;
  downloadPath: string;
  downloadPercent: number;
  downloadedBytes?: number;
  totalBytes?: number;
  speedBytesPerSec?: number;
  etaSeconds?: number | null;
  activeConnections?: number;
  maxConnections?: number;
  message: string;
  restartRequired: boolean;
}

export interface GitHubReleaseCheckResult {
  success: boolean;
  currentVersion: string;
  latestVersion?: string;
  releaseUrl?: string;
  assetUrl?: string;
  upToDate?: boolean;
  updateAvailable?: boolean;
  error?: string;
  assetUrls?: {
    windowsInstaller?: string;
    androidApk?: string;
  };
}

export function normalizeReleaseVersion(value: string): string {
  return String(value || "").trim().replace(/^v/i, "");
}

export async function getRuntimeAppVersion(fallback = DEFAULT_APP_VERSION): Promise<string> {
  try {
    if (typeof window !== "undefined") {
      const electronAPI = (window as any).electronAPI;
      if (electronAPI?.getAppVersion) {
        const ver = await electronAPI.getAppVersion();
        if (ver) return normalizeReleaseVersion(ver);
      }
      const androidUpdater = (window as any).AndroidUpdater;
      if (androidUpdater?.getVersion) {
        const ver = androidUpdater.getVersion();
        if (ver) return normalizeReleaseVersion(ver);
      }
    }
  } catch {
    // fallback
  }
  return normalizeReleaseVersion(fallback);
}

export function compareReleaseVersions(current: string, incoming: string): number {
  const [curBase, curPre = ""] = normalizeReleaseVersion(current).split("-");
  const [incBase, incPre = ""] = normalizeReleaseVersion(incoming).split("-");
  const curParts = curBase.split(".").map((p) => Number.parseInt(p, 10) || 0);
  const incParts = incBase.split(".").map((p) => Number.parseInt(p, 10) || 0);
  const maxLen = Math.max(curParts.length, incParts.length);

  for (let i = 0; i < maxLen; i++) {
    const c = curParts[i] ?? 0;
    const n = incParts[i] ?? 0;
    if (n > c) return 1;
    if (n < c) return -1;
  }
  if (curPre && !incPre) return 1;
  if (!curPre && incPre) return -1;
  return incPre.localeCompare(curPre, undefined, { numeric: true });
}

export function startAndroidApkUpdate(
  downloadUrl?: string,
  latestVersion?: string,
  releaseUrl?: string
): boolean {
  if (!downloadUrl || typeof window === "undefined") return false;
  const androidUpdater = (window as any).AndroidUpdater;
  if (androidUpdater?.downloadAndInstall) {
    androidUpdater.downloadAndInstall(downloadUrl, latestVersion || "", releaseUrl || "");
    return true;
  }
  return false;
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function formatSpeed(bytesPerSec?: number): string {
  if (!bytesPerSec || bytesPerSec <= 0) return "";
  const mb = bytesPerSec / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB/s`;
  return `${Math.round(bytesPerSec / 1024)} KB/s`;
}

export function formatEta(seconds?: number | null): string {
  if (seconds == null || !isFinite(seconds) || seconds <= 0) return "";
  if (seconds < 60) return `${Math.ceil(seconds)}s left`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.ceil(seconds % 60);
  return `${mins}m ${secs}s left`;
}

export async function checkForGithubReleaseUpdate(
  currentVersion?: string
): Promise<GitHubReleaseCheckResult> {
  try {
    const resolvedCurrent = normalizeReleaseVersion(
      currentVersion || (await getRuntimeAppVersion())
    );
    const headers = {
      Accept: "application/vnd.github+json",
      "User-Agent": "Pacific-Budget-Updater",
    };

    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers,
      cache: "no-store",
    });

    if (!res.ok) {
      return {
        success: false,
        currentVersion: resolvedCurrent,
        error: `GitHub release check failed (HTTP ${res.status})`,
      };
    }

    const payload = await res.json();
    if (!payload || payload.draft || payload.prerelease) {
      return { success: true, currentVersion: resolvedCurrent, upToDate: true, updateAvailable: false };
    }

    const latestVersion = normalizeReleaseVersion(payload.tag_name || payload.name || "");
    const releaseUrl = payload.html_url || `https://github.com/${GITHUB_REPO}/releases`;
    const assets: any[] = Array.isArray(payload.assets) ? payload.assets : [];

    const exeAsset = assets.find((a) => {
      const n = String(a?.name || "").toLowerCase();
      return n.endsWith(".exe") && !n.includes("blockmap");
    });
    const apkAsset = assets.find((a) => String(a?.name || "").toLowerCase().endsWith(".apk"));

    const tagName = payload.tag_name || `v${latestVersion}`;
    const base = `https://github.com/${GITHUB_REPO}/releases/download/${tagName}`;
    const windowsInstaller = exeAsset?.browser_download_url || `${base}/Pacific-Budget-Setup-${latestVersion}.exe`;
    const androidApk = apkAsset?.browser_download_url || `${base}/Pacific-Budget-${latestVersion}.apk`;

    const isAndroid =
      typeof navigator !== "undefined" &&
      (/android/i.test(navigator.userAgent) || Boolean((window as any).AndroidUpdater));

    const cmp = compareReleaseVersions(resolvedCurrent, latestVersion);
    return {
      success: true,
      currentVersion: resolvedCurrent,
      latestVersion,
      releaseUrl,
      assetUrl: isAndroid ? androidApk : windowsInstaller,
      upToDate: cmp <= 0,
      updateAvailable: cmp > 0,
      assetUrls: { windowsInstaller, androidApk },
    };
  } catch (err) {
    return {
      success: false,
      currentVersion: normalizeReleaseVersion(currentVersion || DEFAULT_APP_VERSION),
      error: err instanceof Error ? err.message : "Network error checking updates",
    };
  }
}
