import { Building2, Check, Plus, Trash2, CloudDownload, Loader2, Pencil, Copy, Camera, QrCode, ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useWorkspaces } from "@/lib/workspace-store";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState, useEffect, lazy, Suspense } from "react";
import { getAccessToken, findCloudWorkspaces, downloadBudgetFile, getUserEmail, deleteBudgetFile, loadAllCloudWorkspaces, renameCloudBudgetFile } from "@/lib/google-drive";
import { budgetActions, useBudget, getBudgetState, preloadWorkspaces } from "@/lib/budget-store";
import { haptic } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { Capacitor } from "@capacitor/core";
import { toast } from "sonner";
import { useIsMobile } from "@/hooks/use-mobile";

const PaywallModal = lazy(() => import("./PaywallModal").then((m) => ({ default: m.PaywallModal })));
const QrScannerDialog = lazy(() => import("./QrScannerDialog").then((m) => ({ default: m.QrScannerDialog })));

const ENV_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? "";
const ENV_DESKTOP_CLIENT_ID = (import.meta.env.VITE_GOOGLE_DESKTOP_CLIENT_ID as string | undefined)?.trim() ?? "";

export function WorkspaceSwitcher({
  iconOnly,
  variant = iconOnly ? "iconOnly" : "default",
  dataTour,
}: {
  iconOnly?: boolean;
  variant?: "default" | "iconOnly" | "inline";
  dataTour?: string;
}) {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const workspaces = useWorkspaces((s) => s.workspaces);
  const activeId = useWorkspaces((s) => s.activeId);
  const switchWorkspace = useWorkspaces((s) => s.setActive);
  const addWorkspace = useWorkspaces((s) => s.addWorkspace);
  const deleteWorkspace = useWorkspaces((s) => s.deleteWorkspace);
  const renameWorkspace = useWorkspaces((s) => s.renameWorkspace);
  const setIsPro = useWorkspaces((s) => s.setIsPro);

  const activeWorkspace = workspaces.find((w) => w.id === activeId) || workspaces[0];

  const [dropdownOpen, setDropdownOpen] = useState(false);

  useEffect(() => {
    const handleCloseOthers = (e: Event) => {
      const customEv = e as CustomEvent<{ id?: string }>;
      if (customEv.detail?.id !== "workspace-switcher") {
        setDropdownOpen(false);
      }
    };
    window.addEventListener("pb-close-header-menus", handleCloseOthers);
    return () => window.removeEventListener("pb-close-header-menus", handleCloseOthers);
  }, []);

  const handleOpenChange = (open: boolean) => {
    setDropdownOpen(open);
    if (open) {
      window.dispatchEvent(new CustomEvent("pb-close-header-menus", { detail: { id: "workspace-switcher" } }));
      preloadWorkspaces(workspaces.map((w) => `pacific-budget-${w.id}`));
    }
  };
  const [isPaywallOpen, setIsPaywallOpen] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [copySettings, setCopySettings] = useState(true);
  const [sourceWorkspaceId, setSourceWorkspaceId] = useState<string | undefined>(activeId ?? undefined);
  const [addError, setAddError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{id: string, name: string} | null>(null);
  const [deleteFromCloud, setDeleteFromCloud] = useState(false);
  
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [renameName, setRenameName] = useState("");
  const [renameTargetId, setRenameTargetId] = useState("");
  const [renameError, setRenameError] = useState("");

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newName.trim()) {
      try {
        let sourceState: any = null;
        if (copySettings && sourceWorkspaceId) {
          const raw = localStorage.getItem(`pacific-budget-${sourceWorkspaceId}`);
          if (raw) {
            try {
              sourceState = JSON.parse(raw);
            } catch {}
          }
          if (!sourceState && sourceWorkspaceId === activeId) {
            sourceState = getBudgetState();
          }
        }
        
        const newId = addWorkspace(newName.trim());
        if (sourceState) {
          budgetActions.copySettingsFrom(sourceState);
        }
        setIsAddOpen(false);
        setNewName("");
        setAddError("");
        switchWorkspace(newId);
      } catch (err) {
        setAddError(err instanceof Error ? err.message : "Failed to create workspace");
      }
    }
  };

  const handleOpenAdd = () => {
    const isPro = useWorkspaces.getState().isPro;
    if (!isPro && workspaces.length >= 1) {
      setIsPaywallOpen(true);
      return;
    }

    setNewName("");
    setAddError("");
    setCopySettings(true);
    setSourceWorkspaceId(activeId ?? undefined);
    setIsAddOpen(true);
  };

  const handleOpenRename = (e: React.MouseEvent, id: string, currentName: string) => {
    e.stopPropagation();
    setRenameTargetId(id);
    setRenameName(currentName);
    setRenameError("");
    setIsRenameOpen(true);
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const newTrimmed = renameName.trim();
    if (newTrimmed) {
      try {
        const targetId = renameTargetId;
        renameWorkspace(targetId, newTrimmed);
        setIsRenameOpen(false);
        setRenameName("");
        setRenameTargetId("");
        setRenameError("");

        // If this workspace has a cloud file on Google Drive, rename the remote file too!
        const cloud = getBudgetState().cloud;
        const baseClientId = window.electronAPI?.isElectron && ENV_DESKTOP_CLIENT_ID ? ENV_DESKTOP_CLIENT_ID : ENV_CLIENT_ID;
        const effectiveClientId = baseClientId || cloud.googleClientId;
        if (effectiveClientId) {
          let fileId = targetId === activeId ? cloud.driveFileId : null;
          if (!fileId && typeof window !== "undefined") {
            const raw = localStorage.getItem(`pacific-budget-${targetId}`);
            if (raw) {
              try { fileId = JSON.parse(raw)?.state?.cloud?.driveFileId; } catch {}
            }
          }
          if (fileId) {
            getAccessToken(effectiveClientId, { prompt: "none" })
              .then((token) => renameCloudBudgetFile(token, fileId!, newTrimmed, effectiveClientId))
              .catch((err) => console.warn("Failed to rename file in Google Drive:", err));
          }
        }
      } catch (err) {
        setRenameError(err instanceof Error ? err.message : "Failed to rename workspace");
      }
    }
  };

  const handleRestoreAll = async () => {
    setIsScanning(true);
    setRestoreError(null);
    try {
      const cloud = getBudgetState().cloud;
      const baseClientId = window.electronAPI?.isElectron && ENV_DESKTOP_CLIENT_ID ? ENV_DESKTOP_CLIENT_ID : ENV_CLIENT_ID;
      const effectiveClientId = baseClientId || cloud.googleClientId;
      if (!effectiveClientId) throw new Error("Google Client ID not configured.");

      const token = await getAccessToken(effectiveClientId);
      const result = await loadAllCloudWorkspaces(token, effectiveClientId);
      if (result.activePartialState) {
        budgetActions.replaceAll(result.activePartialState);
        budgetActions.setCloud({
          driveFileId: result.activeFileId,
          lastSyncAt: result.activeModifiedTime || new Date().toISOString(),
          driveModifiedAt: result.activeModifiedTime || null,
          connectedEmail: result.connectedEmail,
        });
      }
      toast.success(`Successfully restored ${result.syncedCount} workspaces from Google Drive`);
      setIsRestoreOpen(false);
    } catch (e) {
      setRestoreError(e instanceof Error ? e.message : "Failed to restore all workspaces.");
    } finally {
      setIsScanning(false);
    }
  };

  const [isRestoreOpen, setIsRestoreOpen] = useState(false);
  const [cloudWorkspaces, setCloudWorkspaces] = useState<any[]>([]);
  const [isScanning, setIsScanning] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [deleteCloudTarget, setDeleteCloudTarget] = useState<{ id: string; name: string } | null>(null);
  const [isDeletingCloud, setIsDeletingCloud] = useState(false);

  const handleOpenRestore = async () => {
    setIsRestoreOpen(true);
    setIsScanning(true);
    setRestoreError(null);
    try {
      const cloud = getBudgetState().cloud;
      const baseClientId = window.electronAPI?.isElectron && ENV_DESKTOP_CLIENT_ID ? ENV_DESKTOP_CLIENT_ID : ENV_CLIENT_ID;
      const effectiveClientId = baseClientId || cloud.googleClientId;
      if (!effectiveClientId) throw new Error("Google Client ID not configured. Please set it up in Settings -> Cloud Sync first.");
      
      const token = await getAccessToken(effectiveClientId);
      const found = await findCloudWorkspaces(token, effectiveClientId);
      
      const parsed = found.map(f => {
        let name = f.name.replace(/^pacific-budget-/, "").replace(/\.xlsx$/, "");
        name = name.charAt(0).toUpperCase() + name.slice(1);
        return { ...f, parsedName: name };
      });
      setCloudWorkspaces(parsed);
    } catch (e) {
      setRestoreError(e instanceof Error ? e.message : "Failed to scan Google Drive.");
    } finally {
      setIsScanning(false);
    }
  };

  const handleImport = async (parsedName: string, driveFileId: string, modifiedTime: string) => {
    setIsScanning(true);
    setRestoreError(null);
    try {
      const cloud = getBudgetState().cloud;
      const baseClientId = window.electronAPI?.isElectron && ENV_DESKTOP_CLIENT_ID ? ENV_DESKTOP_CLIENT_ID : ENV_CLIENT_ID;
      const effectiveClientId = baseClientId || cloud.googleClientId;
      
      const token = await getAccessToken(effectiveClientId!);
      
      addWorkspace(parsedName); // Switches activeId immediately
      
      const buf = await downloadBudgetFile(token, driveFileId, effectiveClientId!);
      const { importFromXlsxBuffer } = await import("@/lib/xlsx-sync");
      const partial = await importFromXlsxBuffer(buf);
      budgetActions.replaceAll(partial);
      
      const email = await getUserEmail(token);
      budgetActions.setCloud({
        driveFileId: driveFileId,
        lastSyncAt: modifiedTime || new Date().toISOString(),
        driveModifiedAt: modifiedTime || null,
        connectedEmail: email,
      });
      
      setIsRestoreOpen(false);
    } catch(e) {
      setRestoreError(e instanceof Error ? e.message : "Failed to import workspace.");
    } finally {
      setIsScanning(false);
    }
  };

  const handleDeleteCloudWorkspace = async (fileId: string, parsedName: string) => {
    setIsDeletingCloud(true);
    try {
      const cloud = getBudgetState().cloud;
      const baseClientId = window.electronAPI?.isElectron && ENV_DESKTOP_CLIENT_ID ? ENV_DESKTOP_CLIENT_ID : ENV_CLIENT_ID;
      const effectiveClientId = baseClientId || cloud.googleClientId;
      if (!effectiveClientId) throw new Error("Google Client ID not configured.");

      const token = await getAccessToken(effectiveClientId);
      await deleteBudgetFile(token, fileId, effectiveClientId);

      setCloudWorkspaces((prev) => prev.filter((w) => w.id !== fileId));

      if (getBudgetState().cloud.driveFileId === fileId) {
        budgetActions.setCloud({
          driveFileId: null,
          lastSyncAt: null,
          driveModifiedAt: null,
        });
      }

      toast.success(t("workspace.cloudBackupDeleted", appLanguage));
      setDeleteCloudTarget(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to delete backup from Google Drive.");
    } finally {
      setIsDeletingCloud(false);
    }
  };

  const handleDelete = (e: React.MouseEvent, id: string, name: string) => {
    e.stopPropagation();
    setDeleteTarget({ id, name });
  };

  const confirmDelete = async () => {
    if (deleteTarget) {
      if (deleteFromCloud) {
        try {
          const cloud = getBudgetState().cloud;
          const baseClientId = window.electronAPI?.isElectron && ENV_DESKTOP_CLIENT_ID ? ENV_DESKTOP_CLIENT_ID : ENV_CLIENT_ID;
          const effectiveClientId = baseClientId || cloud.googleClientId;
          if (effectiveClientId) {
            const token = await getAccessToken(effectiveClientId);
            let fileIdToDelete: string | null = null;

            // 1. Check if it is the active workspace
            if (deleteTarget.id === activeId) {
              fileIdToDelete = cloud.driveFileId || null;
            }

            // 2. Check local storage for inactive workspace
            if (!fileIdToDelete) {
              const raw = localStorage.getItem(`pacific-budget-${deleteTarget.id}`);
              if (raw) {
                try {
                  const parsed = JSON.parse(raw);
                  fileIdToDelete = parsed.state?.cloud?.driveFileId || null;
                } catch {}
              }
            }

            // 3. Fallback: Search Google Drive for matching file by name
            if (!fileIdToDelete) {
              const foundFiles = await findCloudWorkspaces(token, effectiveClientId);
              const safeTargetName = deleteTarget.name.replace(/[^a-z0-9]/gi, "-").toLowerCase();
              const matching = foundFiles.find((f) => {
                const cleaned = f.name.replace(/^pacific-budget-/, "").replace(/\.xlsx$/, "").toLowerCase();
                return cleaned === safeTargetName || cleaned === deleteTarget.name.toLowerCase();
              });
              if (matching) {
                fileIdToDelete = matching.id;
              }
            }

            if (fileIdToDelete) {
              await deleteBudgetFile(token, fileIdToDelete, effectiveClientId);
              toast.success(`Deleted "${deleteTarget.name}" from Google Drive`);
            }
          }
        } catch (e) {
          console.error("Failed to delete from cloud:", e);
          toast.error("Failed to delete backup from Google Drive");
        }
      }
      deleteWorkspace(deleteTarget.id);
      setDeleteTarget(null);
      setDeleteFromCloud(false);
    }
  };

  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
  const isMobileView = useIsMobile();
  const showMobileScan = Capacitor.isNativePlatform() || isMobileView;

  const handleScanQr = () => {
    setIsQrScannerOpen(true);
  };

  return (
    <>
    <DropdownMenu
      open={dropdownOpen}
      onOpenChange={handleOpenChange}
    >
      <DropdownMenuTrigger asChild>
        {variant === "inline" ? (
          <button
            type="button"
            data-tour={dataTour}
            onPointerDown={() => window.dispatchEvent(new CustomEvent("pb-close-header-menus", { detail: { id: "workspace-switcher" } }))}
            className="inline-flex items-center justify-center gap-1.5 min-w-0 max-w-[110px] xs:max-w-[140px] sm:max-w-[180px] h-9 rounded-full px-2.5 sm:px-3 text-[11px] font-medium text-foreground/90 bg-secondary/70 hover:bg-secondary/90 border border-secondary transition-all cursor-pointer active:scale-95 select-none shrink-0"
            title={`Active Workspace: ${activeWorkspace?.name}`}
          >
            <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground/80" strokeWidth={2} />
            <span className="truncate tracking-tight font-medium">{activeWorkspace?.name}</span>
            <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground/60" />
          </button>
        ) : variant === "iconOnly" || iconOnly ? (
          <Button
            variant="ghost"
            size="icon"
            data-tour={dataTour}
            onPointerDown={() => window.dispatchEvent(new CustomEvent("pb-close-header-menus", { detail: { id: "workspace-switcher" } }))}
            className="h-9 w-9 rounded-full bg-sidebar-accent text-sidebar-foreground hover:bg-sidebar-accent/80 hover:text-sidebar-foreground transition-colors border border-sidebar-border"
          >
            <Building2 className="h-4 w-4" strokeWidth={2.5} />
          </Button>
        ) : (
          <Button
            variant="ghost"
            onPointerDown={() => window.dispatchEvent(new CustomEvent("pb-close-header-menus", { detail: { id: "workspace-switcher" } }))}
            className="w-full justify-start px-2.5 py-6 mb-4 bg-sidebar-accent/80 hover:bg-sidebar-accent text-sidebar-foreground hover:text-sidebar-foreground border border-sidebar-border transition-colors"
          >
            <Building2 className="mr-2 h-4 w-4 shrink-0 text-sidebar-foreground/75" />
            <div className="flex flex-col items-start text-left truncate flex-1">
              <span className="text-[10px] font-medium uppercase tracking-wider text-sidebar-foreground/65">{t("workspace.activeWorkspace", appLanguage)}</span>
              <span className="text-sm font-semibold text-sidebar-foreground truncate w-full">{activeWorkspace?.name}</span>
            </div>
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[240px]">
        <DropdownMenuLabel className="text-xs text-muted-foreground uppercase tracking-wider">{t("workspace.activeWorkspace", appLanguage)}</DropdownMenuLabel>
        {workspaces.map((w) => (
          <DropdownMenuItem 
            key={w.id} 
            onSelect={(e) => {
              e.preventDefault();
              // Close the dropdown immediately via controlled state, then switch.
              // The budget-store subscriber wraps its work in Promise.resolve().then()
              // so the dropdown exit animation completes before any JSON work begins.
              setDropdownOpen(false);
              haptic("selection");
              switchWorkspace(w.id);
            }}
            className="flex items-center justify-between cursor-pointer py-2"
          >
            <div className="flex items-center gap-2 truncate pr-2">
              <Check className={`h-4 w-4 shrink-0 ${w.id === activeId ? "opacity-100" : "opacity-0"}`} />
              <span className="truncate font-medium">{w.name}</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Button 
                variant="ghost" 
                size="icon" 
                className="h-6 w-6 text-muted-foreground hover:text-foreground hover:bg-muted"
                onClick={(e) => handleOpenRename(e, w.id, w.name)}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              {workspaces.length > 1 && (
                <Button 
                  variant="ghost" 
                  size="icon" 
                  className="h-6 w-6 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                  onClick={(e) => handleDelete(e, w.id, w.name)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={(e) => { e.preventDefault(); handleOpenAdd(); }} className="cursor-pointer font-medium text-primary">
          <Plus className="mr-2 h-4 w-4" />
          {t("workspace.createNew", appLanguage)}...
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={(e) => { e.preventDefault(); handleOpenRestore(); }} className="cursor-pointer font-medium text-primary">
          <CloudDownload className="mr-2 h-4 w-4" />
          {t("workspace.restoreFromCloud", appLanguage)}...
        </DropdownMenuItem>
        {showMobileScan && (
          <DropdownMenuItem 
            onSelect={(e) => { 
              e.preventDefault(); 
              setDropdownOpen(false); 
              handleScanQr(); 
            }} 
            className="cursor-pointer font-medium text-primary"
          >
            <QrCode className="mr-2 h-4 w-4" />
            Scan QR Code...
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>

    {/* Add Workspace Dialog */}
    <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
      <DialogContent className="!left-0 !translate-x-0 !bottom-0 !top-auto !translate-y-0 !rounded-b-none !rounded-t-[32px] w-full max-w-none sm:!left-[50%] sm:!translate-x-[-50%] sm:!bottom-auto sm:!top-[50%] sm:!translate-y-[-50%] sm:!rounded-xl sm:w-[calc(100vw-2rem)] sm:max-w-md max-h-[95dvh] sm:max-h-[85vh] overflow-y-auto p-5 sm:p-6 border-0 shadow-2xl [&>button]:hidden sm:[&>button]:flex">
        <div className="mx-auto mt-[-4px] mb-2 h-1 w-10 rounded-full bg-muted/60 sm:hidden shrink-0" />
        <DialogHeader>
          <DialogTitle>Add New Workspace</DialogTitle>
          <DialogDescription>
            Create a new isolated workspace for another company or project.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleAddSubmit} className="grid gap-4 py-2">
          {addError && <div className="text-sm text-destructive font-medium bg-destructive/10 p-3 rounded-md">{addError}</div>}
          
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Workspace Name</Label>
            <Input 
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Business 2026 or Personal"
              autoFocus
            />
          </div>

          <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 space-y-3">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-foreground">
              <input
                type="checkbox"
                checked={copySettings}
                onChange={(e) => setCopySettings(e.target.checked)}
                className="h-4 w-4 rounded border-primary text-primary focus:ring-primary accent-primary"
              />
              <span className="flex items-center gap-1.5">
                <Copy className="h-3.5 w-3.5 text-primary" />
                Copy settings from existing workspace
              </span>
            </label>

            {copySettings && (
              <div className="space-y-2 pt-2 border-t border-primary/10">
                <Label className="text-[11px] text-muted-foreground">Source Workspace</Label>
                <Select
                  value={sourceWorkspaceId}
                  onValueChange={(id) => setSourceWorkspaceId(id)}
                >
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue placeholder="Select workspace to copy from" />
                  </SelectTrigger>
                  <SelectContent>
                    {workspaces.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name} {w.id === activeId ? "(Current)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[10px] text-muted-foreground leading-tight pt-0.5">
                  ✨ Copies your AI Keys, Custom Categories, Currency, Bank Sources, and Budget Targets into the new workspace.
                </p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setIsAddOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={!newName.trim()}>Create Workspace</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    {/* Rename Workspace Dialog */}
    <Dialog open={isRenameOpen} onOpenChange={setIsRenameOpen}>
      <DialogContent className="!left-0 !translate-x-0 !bottom-0 !top-auto !translate-y-0 !rounded-b-none !rounded-t-[32px] w-full max-w-none sm:!left-[50%] sm:!translate-x-[-50%] sm:!bottom-auto sm:!top-[50%] sm:!translate-y-[-50%] sm:!rounded-xl sm:w-[calc(100vw-2rem)] sm:max-w-md max-h-[95dvh] sm:max-h-[85vh] overflow-y-auto p-5 sm:p-6 border-0 shadow-2xl [&>button]:hidden sm:[&>button]:flex">
        <div className="mx-auto mt-[-4px] mb-2 h-1 w-10 rounded-full bg-muted/60 sm:hidden shrink-0" />
        <DialogHeader>
          <DialogTitle>Rename Workspace</DialogTitle>
          <DialogDescription>
            Change the name of this workspace.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleRenameSubmit} className="grid gap-4 py-2">
          {renameError && <div className="text-sm text-destructive font-medium bg-destructive/10 p-3 rounded-md">{renameError}</div>}
          <Input 
            value={renameName}
            onChange={(e) => setRenameName(e.target.value)}
            placeholder="Enter new workspace name"
            autoFocus
          />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setIsRenameOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={!renameName.trim() || renameName.trim() === activeWorkspace?.name}>Save Changes</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    {/* Delete Workspace Alert */}
    <AlertDialog open={!!deleteTarget} onOpenChange={(open) => {
      if (!open) {
        setDeleteTarget(null);
        setDeleteFromCloud(false);
      }
    }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Are you sure?</AlertDialogTitle>
          <AlertDialogDescription>
            This will permanently delete the workspace <strong>"{deleteTarget?.name}"</strong> and all of its data. This action cannot be undone.
          </AlertDialogDescription>
          <div className="flex items-center space-x-2 pt-2">
            <Checkbox id="delete-cloud" checked={deleteFromCloud} onCheckedChange={(c) => setDeleteFromCloud(!!c)} />
            <Label htmlFor="delete-cloud" className="text-sm font-normal cursor-pointer leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
              Also delete the backup from Google Drive
            </Label>
          </div>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
            Yes, delete workspace
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    {/* Restore from Cloud Dialog */}
    <Dialog open={isRestoreOpen} onOpenChange={setIsRestoreOpen}>
      <DialogContent className="!left-0 !translate-x-0 !bottom-0 !top-auto !translate-y-0 !rounded-b-none !rounded-t-[32px] w-full max-w-none sm:!left-[50%] sm:!translate-x-[-50%] sm:!bottom-auto sm:!top-[50%] sm:!translate-y-[-50%] sm:!rounded-xl sm:w-[calc(100vw-2rem)] sm:max-w-md max-h-[95dvh] sm:max-h-[85vh] overflow-y-auto p-5 sm:p-6 border-0 shadow-2xl [&>button]:hidden sm:[&>button]:flex">
        <div className="mx-auto mt-[-4px] mb-2 h-1 w-10 rounded-full bg-muted/60 sm:hidden shrink-0" />
        <DialogHeader>
          <DialogTitle>{t("workspace.restoreFromCloud", appLanguage)}</DialogTitle>
          <DialogDescription>
            {t("workspace.restoreFromCloudDesc", appLanguage)}
          </DialogDescription>
        </DialogHeader>
        
        <div className="py-4">
          {isScanning ? (
            <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
              <Loader2 className="h-8 w-8 animate-spin mb-4" />
              <p>{t("workspace.scanning", appLanguage)}</p>
            </div>
          ) : restoreError ? (
            <div className="rounded-md bg-destructive/10 p-4 text-sm text-destructive">
              {restoreError}
            </div>
          ) : cloudWorkspaces.length === 0 ? (
              <p className="text-center py-6 text-muted-foreground text-sm">
              {t("workspace.noBackupsFound", appLanguage)}
            </p>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-1 border-b border-border/50">
                <span className="text-xs text-muted-foreground font-medium">
                  {cloudWorkspaces.length} backup{cloudWorkspaces.length > 1 ? "s" : ""} on Drive
                </span>
                <Button
                  size="sm"
                  variant="default"
                  className="h-8 text-xs font-semibold gap-1.5 shadow-xs"
                  onClick={handleRestoreAll}
                  disabled={isScanning}
                >
                  <CloudDownload className="h-3.5 w-3.5" />
                  Restore All
                </Button>
              </div>
              {cloudWorkspaces.map((cw) => {
                const isAlreadyLocal = workspaces.some(
                  (w) =>
                    w.name.toLowerCase() === cw.parsedName.toLowerCase() ||
                    (w.id === "v1" && cw.parsedName.toLowerCase() === "default")
                );

                return (
                  <div key={cw.id} className="flex items-center justify-between p-3 border rounded-lg bg-card gap-2">
                    <div className="flex flex-col overflow-hidden min-w-0 flex-1">
                      <span className="font-semibold truncate">{cw.parsedName}</span>
                      <span className="text-xs text-muted-foreground">
                        {t("workspace.modified", appLanguage)} {new Date(cw.modifiedTime).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isAlreadyLocal ? (
                        <span className="text-xs font-medium text-muted-foreground px-2.5 py-1 bg-muted rounded">
                          {t("workspace.imported", appLanguage)}
                        </span>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleImport(cw.parsedName, cw.id, cw.modifiedTime)}
                          disabled={isScanning || isDeletingCloud}
                        >
                          {t("actions.import", appLanguage)}
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                        title={t("workspace.deleteFromCloud", appLanguage)}
                        onClick={() => setDeleteCloudTarget({ id: cw.id, name: cw.parsedName })}
                        disabled={isScanning || isDeletingCloud}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        
        <DialogFooter>
          <Button variant="ghost" onClick={() => setIsRestoreOpen(false)} disabled={isScanning || isDeletingCloud}>
            {t("actions.close", appLanguage)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* Delete Cloud Backup Alert */}
    <AlertDialog
      open={!!deleteCloudTarget}
      onOpenChange={(open) => {
        if (!open && !isDeletingCloud) setDeleteCloudTarget(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("workspace.deleteCloudBackupTitle", appLanguage)}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("workspace.deleteCloudBackupDesc", appLanguage, { name: deleteCloudTarget?.name || "" })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeletingCloud}>
            {t("actions.cancel", appLanguage) || "Cancel"}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              if (deleteCloudTarget) {
                handleDeleteCloudWorkspace(deleteCloudTarget.id, deleteCloudTarget.name);
              }
            }}
            disabled={isDeletingCloud}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {isDeletingCloud ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Deleting…
              </>
            ) : (
              "Yes, delete from Drive"
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <Suspense fallback={null}>
      {isPaywallOpen && (
        <PaywallModal open={isPaywallOpen} onOpenChange={setIsPaywallOpen} onRestoreClick={handleOpenRestore} />
      )}
      {isQrScannerOpen && (
        <QrScannerDialog
          open={isQrScannerOpen}
          onOpenChange={setIsQrScannerOpen}
          onSuccess={(token) => {
            setIsPro(true, token);
            toast.success("Pro license successfully linked!");
          }}
        />
      )}
    </Suspense>
    </>
  );
}
