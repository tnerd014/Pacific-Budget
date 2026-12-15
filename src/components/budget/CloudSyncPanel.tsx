import { useState, useEffect, useCallback, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  CloudUpload,
  CloudDownload,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  LogIn,
  ExternalLink,
  RefreshCw,
  X,
  Upload,
  UserCircle,
  MonitorSmartphone,
  Save,
  Pencil,
  Trash2,
  Clock,
  ShieldAlert,
  Info,
  Sparkles,
  HelpCircle,
  History,
} from "lucide-react";
import { budgetActions, useBudget, getBudgetState } from "@/lib/budget-store";
import { formatDateTimeForDisplay } from "@/lib/date-format";
import { t } from "@/lib/i18n";
import {
  getAccessToken,
  findBudgetFile,
  uploadBudgetFile,
  downloadBudgetFile,
  getRemoteModifiedTime,
  getUserEmail,
  signOut as driveSignOut,
  loadAllCloudWorkspaces,
} from "@/lib/google-drive";

const ENV_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? "";
const ENV_DESKTOP_CLIENT_ID = (import.meta.env.VITE_GOOGLE_DESKTOP_CLIENT_ID as string | undefined)?.trim() ?? "";

/** Returns true when the Drive file is newer than the last time this device synced. */
function isDriveNewer(driveModifiedAt: string | null, lastSyncAt: string | null): boolean {
  if (!driveModifiedAt || !lastSyncAt) return false;
  return new Date(driveModifiedAt) > new Date(lastSyncAt);
}

export function CloudSyncPanel() {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const hideSettingsDescriptions = useBudget((s) => s.hideSettingsDescriptions);
  const cloud = useBudget((s) => s.cloud);
  const syncDevices = useBudget((s) => s.syncDevices || []);
  const dateDisplayFormat = useBudget((s) => s.dateDisplayFormat);
  const baseClientId = window.electronAPI?.isElectron && ENV_DESKTOP_CLIENT_ID ? ENV_DESKTOP_CLIENT_ID : ENV_CLIENT_ID;
  const effectiveClientId = baseClientId || cloud.googleClientId;
  const ownerConfigured = !!baseClientId;

  const [localClientId, setLocalClientId] = useState(cloud.googleClientId);
  const [localDeviceName, setLocalDeviceName] = useState(cloud.deviceName || "My Device");
  const [editingDeviceName, setEditingDeviceName] = useState(false);
  const [busy, setBusy] = useState<"idle" | "backup" | "load">("idle");
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [connected, setConnected] = useState(false);
  const [staleDismissed, setStaleDismissed] = useState(false);

  // Dialog states for user safety & confirmation
  const [confirmLoadOpen, setConfirmLoadOpen] = useState(false);
  const [deviceToRemove, setDeviceToRemove] = useState<{ id: string; name: string } | null>(null);

  const isStale = !staleDismissed && isDriveNewer(cloud.driveModifiedAt, cloud.lastSyncAt);
  const isConnected = !!(cloud.lastSyncAt || connected);

  // ─── Silent cross-device change check ──────────────────────────────────────
  const checkForRemoteChanges = useCallback(async () => {
    const snap = getBudgetState();
    if (!snap.cloud.driveFileId || !effectiveClientId) return;
    try {
      const token = await getAccessToken(effectiveClientId, { prompt: "none" });
      const modifiedTime = await getRemoteModifiedTime(token, snap.cloud.driveFileId, effectiveClientId);
      if (modifiedTime) {
        budgetActions.setCloud({ driveModifiedAt: modifiedTime });
        setStaleDismissed(false);
      }
    } catch {
      // Silent — don't surface token errors during background checks
    }
  }, [effectiveClientId]);

  useEffect(() => {
    if (cloud.driveFileId) checkForRemoteChanges();
    const onFocus = () => { if (getBudgetState().cloud.driveFileId) checkForRemoteChanges(); };
    const onSwitched = () => { if (getBudgetState().cloud.driveFileId) checkForRemoteChanges(); };
    window.addEventListener("focus", onFocus);
    window.addEventListener("workspace-switched", onSwitched);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("workspace-switched", onSwitched);
    };
  }, [checkForRemoteChanges, cloud.driveFileId]);

  // ─── Core operations ─────────────────────────────────────────────────────
  const backup = async (silent = false) => {
    try {
      setBusy("backup"); if (!silent) setMsg(null);
      const token = await getAccessToken(effectiveClientId);
      const now = new Date().toISOString();
      budgetActions.recordSyncInfo(now);
      const fullState = getBudgetState();
      const { exportToXlsxBuffer } = await import("@/lib/xlsx-sync");
      const buf = await exportToXlsxBuffer(fullState);
      const fileId = await uploadBudgetFile(token, buf, fullState.cloud.driveFileId, effectiveClientId);
      const email = fullState.cloud.connectedEmail ?? await getUserEmail(token);
      budgetActions.setCloud({
        driveFileId: fileId,
        lastSyncAt: now,
        driveModifiedAt: now,
        connectedEmail: email,
        lastAutoBackupAt: now,
      });
      setStaleDismissed(false);
      setMsg({ kind: "ok", text: silent ? "Auto-backed up to Google Drive." : "Backed up to your Google Drive." });
    } catch (e) {
      if (!silent) setMsg({ kind: "err", text: e instanceof Error ? e.message : "Back up failed" });
    } finally { setBusy("idle"); }
  };

  const loadFromCloud = async () => {
    try {
      setBusy("load"); setMsg(null);
      const token = await getAccessToken(effectiveClientId);
      const result = await loadAllCloudWorkspaces(token, effectiveClientId);
      if (result.totalFound === 0) {
        setMsg({ kind: "err", text: "No backup found in Drive for this account." });
        return;
      }
      if (result.activePartialState) {
        budgetActions.replaceAll(result.activePartialState);
        budgetActions.setCloud({
          driveFileId: result.activeFileId,
          lastSyncAt: result.activeModifiedTime || new Date().toISOString(),
          driveModifiedAt: result.activeModifiedTime || null,
          connectedEmail: result.connectedEmail,
        });
      }
      setStaleDismissed(true);
      const countMsg = result.syncedCount > 1
        ? `Loaded latest data for ${result.syncedCount} workspaces from Google Drive.`
        : t("sync.loadedLatestDrive", appLanguage);
      setMsg({ kind: "ok", text: countMsg });
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Load failed" });
    } finally { setBusy("idle"); }
  };

  // ─── Auto-Backup Interval Effect ──────────────────────────────────────────
  useEffect(() => {
    if (!cloud.autoBackupEnabled || !isConnected || !effectiveClientId) return;
    const freq = cloud.autoBackupFrequency || "launch";
    const last = cloud.lastAutoBackupAt ? new Date(cloud.lastAutoBackupAt).getTime() : 0;
    const now = Date.now();
    let thresholdMs = 10 * 60 * 1000; // default 10m for launch
    if (freq === "1h") thresholdMs = 60 * 60 * 1000;
    else if (freq === "6h") thresholdMs = 6 * 60 * 60 * 1000;
    else if (freq === "24h") thresholdMs = 24 * 60 * 60 * 1000;

    if (now - last > thresholdMs && busy === "idle") {
      backup(true);
    }
  }, [cloud.autoBackupEnabled, cloud.autoBackupFrequency, cloud.lastAutoBackupAt, isConnected, effectiveClientId, busy]);

  // ─── Silent email fetch if missing ─────────────────────────────────────────
  useEffect(() => {
    if (isConnected && !cloud.connectedEmail && effectiveClientId) {
      getAccessToken(effectiveClientId, { prompt: "none" })
        .then(async (token) => {
          const email = await getUserEmail(token);
          if (email) budgetActions.setCloud({ connectedEmail: email });
        })
        .catch(() => {});
    }
  }, [isConnected, cloud.connectedEmail, effectiveClientId]);

  // ─── Conflict state ───────────────────────────────────────────────────────
  const [conflictFileId, setConflictFileId] = useState<string | null>(null);
  const [conflictFileModifiedTime, setConflictFileModifiedTime] = useState<string | null>(null);
  const [conflictToken, setConflictToken] = useState<string | null>(null);

  const executeLoad = async (token: string, fileId: string, modifiedTime: string) => {
    setBusy("load");
    try {
      const result = await loadAllCloudWorkspaces(token, effectiveClientId);
      if (result.activePartialState) {
        budgetActions.replaceAll(result.activePartialState);
        budgetActions.setCloud({
          driveFileId: result.activeFileId || fileId,
          lastSyncAt: result.activeModifiedTime || modifiedTime || new Date().toISOString(),
          driveModifiedAt: result.activeModifiedTime || modifiedTime || null,
          connectedEmail: result.connectedEmail,
        });
      } else {
        const buf = await downloadBudgetFile(token, fileId, effectiveClientId);
        const { importFromXlsxBuffer } = await import("@/lib/xlsx-sync");
        const partial = await importFromXlsxBuffer(buf);
        budgetActions.replaceAll(partial);
        const email = getBudgetState().cloud.connectedEmail ?? await getUserEmail(token);
        budgetActions.setCloud({
          driveFileId: fileId,
          lastSyncAt: modifiedTime || new Date().toISOString(),
          driveModifiedAt: modifiedTime || null,
          connectedEmail: email,
        });
      }
      setStaleDismissed(true);
      const text = result.syncedCount > 1
        ? `Connected. Restored ${result.syncedCount} workspaces from your Drive.`
        : "Connected. Loaded existing backup from your Drive.";
      setMsg({ kind: "ok", text });
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Load failed" });
    } finally { setBusy("idle"); }
  };

  const executeBackupNew = async (token: string, existingFileId: string | null) => {
    setBusy("backup");
    try {
      const now = new Date().toISOString();
      budgetActions.recordSyncInfo(now);
      const { exportToXlsxBuffer } = await import("@/lib/xlsx-sync");
      const buf = await exportToXlsxBuffer(getBudgetState());
      const newId = await uploadBudgetFile(token, buf, existingFileId, effectiveClientId);
      const email = getBudgetState().cloud.connectedEmail ?? await getUserEmail(token);
      budgetActions.setCloud({ driveFileId: newId, lastSyncAt: now, driveModifiedAt: now, connectedEmail: email });
      setStaleDismissed(false);
      setMsg({ kind: "ok", text: "Connected. Uploaded current data to Drive." });
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Upload failed" });
    } finally { setBusy("idle"); }
  };

  const connectAndSync = async () => {
    try {
      setBusy("backup"); setMsg(null);
      const token = await getAccessToken(effectiveClientId);
      setConnected(true);
      // Fetch email eagerly on connect
      const email = await getUserEmail(token);
      if (email) budgetActions.setCloud({ connectedEmail: email });

      const snap = getBudgetState();
      const found = snap.cloud.driveFileId
        ? { id: snap.cloud.driveFileId, modifiedTime: snap.cloud.driveModifiedAt ?? "" }
        : await findBudgetFile(token, effectiveClientId);
      const hasLocalData = snap.transactions.length > 0 || Object.keys(snap.monthlyBudgets).length > 0;

      if (found && hasLocalData) {
        budgetActions.setCloud({ driveModifiedAt: found.modifiedTime || null });
        setConflictFileId(found.id);
        setConflictFileModifiedTime(found.modifiedTime);
        setConflictToken(token);
        setBusy("idle");
        return;
      }
      if (found) {
        await executeLoad(token, found.id, found.modifiedTime);
      } else {
        await executeBackupNew(token, null);
      }
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Sign-in failed" });
      setBusy("idle");
    }
  };

  const handleConflictResolve = async (action: "load" | "backup") => {
    if (!conflictToken || !conflictFileId) return;
    const t = conflictToken;
    const f = conflictFileId;
    const m = conflictFileModifiedTime ?? "";
    setConflictToken(null); setConflictFileId(null); setConflictFileModifiedTime(null);
    if (action === "load") await executeLoad(t, f, m);
    else await executeBackupNew(t, f);
  };

  const disconnect = () => {
    driveSignOut();
    setConnected(false);
    setStaleDismissed(true);
    budgetActions.setCloud({ driveFileId: null, lastSyncAt: null, driveModifiedAt: null, connectedEmail: null });
    setMsg({ kind: "ok", text: "Disconnected. Your Drive file is untouched." });
  };

  const exportLocal = async () => {
    const { downloadXlsx, exportToXlsxBuffer } = await import("@/lib/xlsx-sync");
    downloadXlsx(await exportToXlsxBuffer(getBudgetState()));
  };

  const importLocal = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const { importFromXlsxBuffer } = await import("@/lib/xlsx-sync");
        const partial = await importFromXlsxBuffer(reader.result as ArrayBuffer);
        budgetActions.replaceAll(partial);
        setMsg({ kind: "ok", text: "Imported file." });
      } catch (e) {
        setMsg({ kind: "err", text: e instanceof Error ? e.message : "Import failed" });
      }
    };
    reader.readAsArrayBuffer(file);
  };

  return (
    <div className="flex flex-col gap-6">

      {/* ── Cross-device stale banner ─────────────────────────────────────── */}
      {isStale && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs shadow-xs">
          <div className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-500 animate-pulse" />
            <div>
              <p className="font-bold text-foreground text-sm">{t("sync.newerVersionTitle", appLanguage)}</p>
              <p className="text-muted-foreground mt-0.5 leading-relaxed">
                {t("sync.newerVersionDesc", appLanguage, { date: cloud.driveModifiedAt ? formatDateTimeForDisplay(cloud.driveModifiedAt, `${dateDisplayFormat} HH:mm`) : "" })}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              size="sm"
              className="h-8 bg-amber-600 hover:bg-amber-700 text-white font-semibold px-3 text-xs shadow-xs rounded-xl"
              disabled={busy !== "idle"}
              onClick={() => setConfirmLoadOpen(true)}
            >
              <CloudDownload className="mr-1.5 h-3.5 w-3.5" />
              {t("sync.loadLatest", appLanguage)}
            </Button>
            <button
              aria-label="Dismiss"
              className="rounded-lg p-1 text-muted-foreground hover:text-foreground hover:bg-muted/60"
              onClick={() => setStaleDismissed(true)}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* ── Google Drive Cloud Sync Section ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("sync.title", appLanguage)}</p>
        {ownerConfigured ? (
          <div className="space-y-3 rounded-2xl border border-border/70 p-4 bg-card overflow-hidden">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-sm font-bold text-foreground flex items-center gap-2">
                  {t("sync.cloudSynchronization", appLanguage)}
                </Label>
                {!hideSettingsDescriptions && (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {t("sync.desc", appLanguage)}
                  </p>
                )}
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-success/15 text-success border border-success/30 px-2.5 py-1 text-[10px] font-bold">
                <CheckCircle2 className="h-3 w-3" /> {t("sync.ready", appLanguage)}
              </span>
            </div>

            {/* Connected account pill */}
            {isConnected && (
              <div className="flex items-center justify-between rounded-xl bg-muted/40 px-3.5 py-2.5 text-xs border border-border/50">
                <div className="flex items-center gap-2 min-w-0">
                  <UserCircle className="h-4 w-4 shrink-0 text-primary" />
                  <span className="truncate font-semibold text-foreground">
                    {cloud.connectedEmail || t("sync.connectedAccount", appLanguage)}
                  </span>
                </div>
                <Button variant="ghost" size="sm" className="h-7 text-[11px] text-destructive hover:bg-destructive/10 rounded-lg" onClick={disconnect}>
                  {t("sync.disconnect", appLanguage)}
                </Button>
              </div>
            )}

            {!cloud.lastSyncAt && !connected ? (
              <Button className="w-full font-bold h-10 rounded-xl" onClick={connectAndSync} disabled={busy !== "idle"}>
                <LogIn className="mr-2 h-4 w-4" /> {busy === "backup" ? t("sync.connecting", appLanguage) : t("sync.signInAndSync", appLanguage)}
              </Button>
            ) : (
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-2 gap-2.5">
                  {/* Back Up Button */}
                  <Button
                    onClick={() => backup(false)}
                    disabled={busy !== "idle"}
                    className={`h-10 rounded-xl font-bold ${isStale ? "bg-secondary text-foreground hover:bg-secondary/80 border border-border" : "bg-primary text-primary-foreground shadow-xs"}`}
                  >
                    <CloudUpload className="mr-1.5 h-4 w-4" />
                    {busy === "backup" ? t("sync.backingUp", appLanguage) : t("sync.backup", appLanguage)}
                  </Button>

                  {/* Load from Cloud Button */}
                  <Button
                    variant={isStale ? "default" : "outline"}
                    onClick={() => setConfirmLoadOpen(true)}
                    disabled={busy !== "idle"}
                    className={`h-10 rounded-xl font-bold ${isStale ? "bg-amber-600 hover:bg-amber-700 text-white shadow-xs" : ""}`}
                  >
                    <CloudDownload className="mr-1.5 h-4 w-4" />
                    {busy === "load" ? t("sync.loading", appLanguage) : isStale ? t("sync.loadLatestNewer", appLanguage) : t("sync.load", appLanguage)}
                  </Button>
                </div>

                {/* Sub-text explanation */}
                {!hideSettingsDescriptions && (
                  <div className="grid grid-cols-2 gap-2 text-[10px] text-muted-foreground px-1 leading-snug">
                    <div>📤 {t("sync.backupDesc", appLanguage)}</div>
                    <div>📥 {t("sync.loadDesc", appLanguage)}</div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3 rounded-2xl border border-border/70 p-4 bg-card overflow-hidden">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Google Client ID</Label>
              <Input
                value={localClientId}
                onChange={(e) => setLocalClientId(e.target.value)}
                placeholder="Paste your Google OAuth Client ID..."
                className="text-xs h-9"
              />
            </div>
            <Button className="w-full font-bold h-9 rounded-xl" onClick={() => budgetActions.setCloud({ googleClientId: localClientId })}>
              {t("sync.saveClientId", appLanguage)}
            </Button>
            <div className="text-[11px] text-muted-foreground text-center">
              <a href="https://console.cloud.google.com/" target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1 hover:text-foreground">
                {t("sync.getClientIdHelp", appLanguage)} <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        )}
      </section>

      {/* ── Last Backed Up Timestamp Card ── */}
      {cloud.lastSyncAt && (
        <div className="flex items-center justify-between text-xs bg-card rounded-2xl px-4 py-3 border border-border/70">
          <div className="flex items-center gap-2 text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-success" />
            <span>{t("sync.lastBackup", appLanguage)}: <b className="text-foreground">{formatDateTimeForDisplay(cloud.lastSyncAt, `${dateDisplayFormat} HH:mm`)}</b></span>
          </div>
          {cloud.lastAutoBackupAt && (
            <span className="text-[10px] text-muted-foreground flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" /> Auto: {formatDateTimeForDisplay(cloud.lastAutoBackupAt, "HH:mm")}
            </span>
          )}
        </div>
      )}

      {/* ── Background Backup Automation Section ── */}
      {isConnected && (
        <section>
          <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("sync.backgroundHeader", appLanguage)}</p>
          <div className="rounded-2xl border border-border/70 bg-card divide-y divide-border/60 overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="space-y-0.5 min-w-0 flex-1">
                <Label className="text-sm font-normal text-foreground flex items-center gap-1.5">
                  <RefreshCw className="h-3.5 w-3.5 text-primary" /> {t("sync.autoBackup", appLanguage)}
                </Label>
                {!hideSettingsDescriptions && (
                  <p className="text-xs text-muted-foreground">
                    {t("sync.autoBackupDesc", appLanguage)}
                  </p>
                )}
              </div>
              <Switch
                checked={!!cloud.autoBackupEnabled}
                onCheckedChange={(checked) => budgetActions.setCloud({ autoBackupEnabled: checked })}
              />
            </div>

            {cloud.autoBackupEnabled && (
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="space-y-0.5 min-w-0 flex-1">
                  <Label className="text-sm font-normal text-foreground">{t("sync.backupScheduleFrequency", appLanguage)}</Label>
                  {!hideSettingsDescriptions && (
                    <p className="text-xs text-muted-foreground">{t("sync.backupScheduleFrequencyDesc", appLanguage)}</p>
                  )}
                </div>
                <div className="w-[48%] max-w-[200px]">
                  <Select
                    value={cloud.autoBackupFrequency || "launch"}
                    onValueChange={(val: any) => budgetActions.setCloud({ autoBackupFrequency: val })}
                  >
                    <SelectTrigger className="w-full h-9 text-xs">
                      <SelectValue placeholder="Select frequency" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="launch">{t("sync.freqStartup", appLanguage)}</SelectItem>
                      <SelectItem value="1h">{t("sync.freq1h", appLanguage)}</SelectItem>
                      <SelectItem value="6h">{t("sync.freq6h", appLanguage)}</SelectItem>
                      <SelectItem value="24h">{t("sync.freq24h", appLanguage)}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ── Conflict resolution ── */}
      {conflictFileId && conflictToken && (
        <div className="rounded-2xl border border-amber-500/50 bg-amber-500/10 p-4 shadow-xs">
          <div className="mb-2 flex items-center gap-2 text-sm font-bold text-amber-600 dark:text-amber-400">
            <AlertCircle className="h-4 w-4" />
            {t("sync.existingBackupFound", appLanguage)}
          </div>
          {conflictFileModifiedTime && (
            <p className="mb-1 text-[11px] text-muted-foreground">
              {t("sync.lastSynced", appLanguage)} {formatDateTimeForDisplay(conflictFileModifiedTime, `${dateDisplayFormat} HH:mm`)}
            </p>
          )}
          <p className="mb-4 text-xs text-muted-foreground leading-relaxed">
            {t("sync.existingBackupFoundDesc", appLanguage)}
          </p>
          <div className="flex flex-col gap-2">
            <Button size="sm" variant="default" className="rounded-xl" onClick={() => handleConflictResolve("load")}>
              <CloudDownload className="mr-2 h-4 w-4" />
              {t("sync.loadCloudVersion", appLanguage)}
            </Button>
            <Button size="sm" variant="outline" className="rounded-xl" onClick={() => handleConflictResolve("backup")}>
              <CloudUpload className="mr-2 h-4 w-4" />
              {t("sync.backupThisDevice", appLanguage)}
            </Button>
            <Button size="sm" variant="ghost" className="rounded-xl" onClick={() => { setConflictFileId(null); setConflictToken(null); setConflictFileModifiedTime(null); }}>
              {t("actions.cancel", appLanguage)}
            </Button>
          </div>
        </div>
      )}

      {/* ── Status message ── */}
      {msg && (
        <div className={`flex items-start gap-2 rounded-2xl border p-3.5 text-xs ${msg.kind === "ok" ? "border-success/40 bg-success/10 text-foreground" : "border-destructive/40 bg-destructive/10 text-destructive"}`}>
          {msg.kind === "ok" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />}
          <span className="font-medium">{msg.text}</span>
        </div>
      )}

      {/* ── Connected Devices Registry Section ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("sync.connectedDevices", appLanguage)}</p>
        <div className="rounded-2xl border border-border/70 p-4 bg-card space-y-3 overflow-hidden">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
              <MonitorSmartphone className="h-4 w-4 text-primary" />
              {t("sync.deviceRegistry", appLanguage)} ({syncDevices.length})
            </div>
            <button
              type="button"
              onClick={() => setEditingDeviceName((v) => !v)}
              className={`rounded-lg px-2 py-1 text-xs font-semibold flex items-center gap-1 transition-colors ${
                editingDeviceName
                  ? "bg-primary/15 text-primary"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
              }`}
              title={editingDeviceName ? "Done editing" : "Edit this device name"}
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>{editingDeviceName ? t("actions.done", appLanguage) : t("sync.renameDevice", appLanguage)}</span>
            </button>
          </div>

          {!hideSettingsDescriptions && (
            <p className="text-xs text-muted-foreground leading-relaxed">
              {t("sync.deviceRegistryDesc", appLanguage)}
            </p>
          )}

          {editingDeviceName && (
            <div className="p-3 rounded-xl border border-primary/30 bg-muted/20 space-y-2">
              <Label className="text-[11px] font-semibold text-foreground">{t("sync.renameThisDeviceTitle", appLanguage)}</Label>
              <div className="flex gap-2">
                <Input
                  value={localDeviceName}
                  onChange={(e) => setLocalDeviceName(e.target.value)}
                  className="h-8 text-xs flex-1"
                  placeholder="e.g. Work Laptop, Personal iPhone"
                  autoFocus
                />
                <Button 
                  size="sm" 
                  className="h-8 px-3 text-xs font-semibold rounded-lg" 
                  onClick={() => {
                    budgetActions.updateDeviceName(localDeviceName);
                    setMsg({ kind: "ok", text: "Device name updated." });
                    setEditingDeviceName(false);
                  }}
                  disabled={!localDeviceName.trim() || localDeviceName === cloud.deviceName}
                >
                  <Save className="h-3.5 w-3.5 mr-1" /> {t("actions.save", appLanguage)}
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-2 pt-1">
            {syncDevices.length === 0 ? (
              <p className="text-xs text-muted-foreground italic text-center py-3">
                {t("sync.noDevices", appLanguage)}
              </p>
            ) : (
              syncDevices.map((dev) => {
                const isMe = dev.id === cloud.deviceId;
                return (
                  <div key={dev.id} className={`flex items-center justify-between rounded-xl border p-3 text-xs transition-colors ${isMe ? "bg-primary/10 border-primary/30 font-medium" : "bg-muted/20 border-border/50"}`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MonitorSmartphone className={`h-4 w-4 shrink-0 ${isMe ? "text-primary" : "text-muted-foreground"}`} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-foreground truncate">{dev.name}</span>
                          {isMe && (
                            <span className="bg-primary/20 text-primary px-1.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider">
                              {t("sync.thisDevice", appLanguage)}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-muted-foreground mt-0.5">
                          {t("sync.lastSynced", appLanguage)} {formatDateTimeForDisplay(dev.lastSyncAt, `${dateDisplayFormat} HH:mm`)}
                        </div>
                      </div>
                    </div>

                    {!isMe && (
                      <button
                        type="button"
                        onClick={() => setDeviceToRemove({ id: dev.id, name: dev.name })}
                        className="shrink-0 p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                        title={`Remove ${dev.name} from sync registry`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* ── Local Data & Revisions Section ── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t("sync.localDataHistory", appLanguage)}</p>
        <div className="rounded-2xl border border-border/70 p-4 bg-card space-y-4 overflow-hidden">
          {/* Version History Info Callout */}
          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3.5 text-xs space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-foreground">
              <History className="h-4 w-4 text-indigo-500" />
              {t("sync.backupRevisionTitle", appLanguage)}
            </div>
            {!hideSettingsDescriptions && (
              <p className="text-muted-foreground text-xs leading-relaxed">
                {t("sync.backupRevisionDesc", appLanguage)}
              </p>
            )}
          </div>

          {/* Local File Import / Export */}
          <div>
            <p className="text-xs font-semibold text-foreground mb-1">{t("sync.localExcelBackup", appLanguage)}</p>
            {!hideSettingsDescriptions && (
              <p className="text-xs text-muted-foreground mb-3">
                {t("sync.localExcelBackupDesc", appLanguage)}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              <Button variant="outline" onClick={exportLocal} className="h-9 text-xs font-semibold rounded-xl">
                <FileSpreadsheet className="mr-1.5 h-4 w-4 text-emerald-600" /> {t("actions.export", appLanguage)} .xlsx
              </Button>
              <label className="inline-flex">
                <input
                  type="file"
                  accept=".xlsx"
                  className="hidden"
                  onChange={(e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (f) importLocal(f); e.target.value = ""; }}
                />
                <span className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-input bg-background px-3 py-2 text-xs font-semibold shadow-xs hover:bg-accent transition-colors">
                  <Upload className="h-4 w-4 text-primary" /> {t("actions.import", appLanguage)} .xlsx
                </span>
              </label>
            </div>
          </div>
        </div>
      </section>

      {/* ── Confirmation Dialog: Load from Cloud (Data Overwrite Protection) ── */}
      <AlertDialog open={confirmLoadOpen} onOpenChange={setConfirmLoadOpen}>
        <AlertDialogContent className="max-w-md rounded-2xl p-6 bg-card border-border shadow-2xl">
          <AlertDialogHeader>
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <AlertDialogTitle className="text-base font-bold text-foreground">
                  {t("sync.overwriteDialogTitle", appLanguage)}
                </AlertDialogTitle>
                <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
                  {t("sync.overwriteDialogDesc", appLanguage)}
                </AlertDialogDescription>
              </div>
            </div>
          </AlertDialogHeader>

          <AlertDialogFooter className="mt-6 flex flex-col sm:flex-row gap-2">
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl text-xs font-medium border-border"
              onClick={() => setConfirmLoadOpen(false)}
            >
              {t("actions.cancel", appLanguage)}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl text-xs font-medium text-indigo-600 border-indigo-500/30 hover:bg-indigo-500/10"
              onClick={async () => {
                await exportLocal();
              }}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 mr-1" /> {t("sync.exportBackupFirst", appLanguage)}
            </Button>
            <Button
              size="sm"
              className="rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white"
              onClick={() => {
                setConfirmLoadOpen(false);
                loadFromCloud();
              }}
            >
              <CloudDownload className="h-3.5 w-3.5 mr-1" /> {t("sync.confirmAndLoad", appLanguage)}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Confirmation Dialog: Remove Device from Sync Registry ───────────── */}
      <AlertDialog open={!!deviceToRemove} onOpenChange={(open) => !open && setDeviceToRemove(null)}>
        <AlertDialogContent className="max-w-md rounded-2xl p-6 bg-card border-border shadow-2xl">
          <AlertDialogHeader>
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-destructive/15 text-destructive">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <AlertDialogTitle className="text-base font-bold text-foreground">
                  {t("sync.removeDeviceTitle", appLanguage, { name: deviceToRemove?.name || "" })}
                </AlertDialogTitle>
                <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
                  {t("sync.removeDeviceDesc", appLanguage)}
                </AlertDialogDescription>
              </div>
            </div>
          </AlertDialogHeader>

          <AlertDialogFooter className="mt-6 flex flex-row justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl text-xs font-medium"
              onClick={() => setDeviceToRemove(null)}
            >
              {t("actions.cancel", appLanguage)}
            </Button>
            <Button
              size="sm"
              className="rounded-xl text-xs font-bold bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deviceToRemove) {
                  budgetActions.removeSyncDevice(deviceToRemove.id);
                  setMsg({ kind: "ok", text: `Removed ${deviceToRemove.name} from sync registry.` });
                  setDeviceToRemove(null);
                }
              }}
            >
              {t("sync.removeDeviceBtn", appLanguage)}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}