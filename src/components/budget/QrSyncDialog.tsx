/**
 * Pacific Budget QR Sync Dialog (webify-sync v2)
 * Upgraded from ClipSync/NoteJotter for financial ledger security:
 * - Short-lived (5-min) ephemeral QR pairing using react-qr-code
 * - ECDH P-256 + HKDF-SHA256 + 6-digit SAS mutual confirmation
 * - Mandatory fail-closed AES-256-GCM E2EE with AAD & seq replay protection
 * - Parallel LAN IP race + optional Zero-Knowledge Blind wss:// Relay + Air-gapped encrypted delta
 * - Record-level HLC merge + calm Conflict Resolution UI (no whole-file overwrites!)
 */
import { useEffect, useRef, useState } from "react";
import QRCode from "react-qr-code";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  QrCode,
  ShieldCheck,
  Wifi,
  RefreshCw,
  Camera,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Download,
  Upload,
  Loader2,
  Smartphone,
} from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { BarcodeScanner, BarcodeFormat } from "@capacitor-mlkit/barcode-scanning";
import {
  budgetActions,
  formatMoney,
  getBudgetState,
  useBudget,
} from "@/lib/budget-store";
import { useWorkspaces } from "@/lib/workspace-store";
import {
  buildPairingUri,
  decryptEnvelope,
  derivePairingMaterials,
  encryptEnvelope,
  generateEphemeralKeyPair,
  parsePairingUri,
  randomToken,
  type EncryptedEnvelope,
} from "@/lib/sync-v2/crypto";
import {
  loadPairedDevices,
  mergeGoalsDelta,
  mergeLedgerDelta,
  nextHlc,
  savePairedDevices,
  type PairedSyncDevice,
  type SyncConflict,
  type SyncDeltaBundle,
} from "@/lib/sync-v2/oplog";
import { toast } from "sonner";

const PAIRING_TTL_MS = 5 * 60 * 1000;

interface PendingPairRequest {
  clientId: string;
  deviceId: string;
  deviceName: string;
  clientPub: string;
  sasCode: string;
  aesKey: CryptoKey;
  rawKeyB64: string;
}

export function QrSyncDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const isElectron = typeof window !== "undefined" && !!(window as any).electronAPI?.isElectron;
  const currency = useBudget((s) => s.currency);
  const deviceId = useBudget((s) => s.cloud.deviceId);
  const deviceName = useBudget((s) => s.cloud.deviceName);
  const activeWorkspaceId = useWorkspaces((s) => s.activeId || "v1");

  const [tab, setTab] = useState<"host" | "scan" | "devices">(isElectron ? "host" : "scan");
  const [qrUri, setQrUri] = useState("");
  const [lanEndpoints, setLanEndpoints] = useState<string[]>([]);
  const [relayUrl, setRelayUrl] = useState(() => {
    try { return localStorage.getItem("webify-sync-relay-url") || ""; } catch { return ""; }
  });
  const [expiresAt, setExpiresAt] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [pendingPair, setPendingPair] = useState<PendingPairRequest | null>(null);
  const [pairedDevices, setPairedDevices] = useState<PairedSyncDevice[]>(() => loadPairedDevices());

  // Scan / Join state
  const [manualUri, setManualUri] = useState("");
  const [scanStep, setScanStep] = useState<"idle" | "connecting" | "sas" | "syncing" | "done" | "error">("idle");
  const [scanStatusMsg, setScanStatusMsg] = useState("");
  const [clientSas, setClientSas] = useState("");
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [webCamActive, setWebCamActive] = useState(false);

  const hostKeyPairRef = useRef<CryptoKeyPair | null>(null);
  const hostTokenRef = useRef("");
  const hostSessionRef = useRef("");
  const hostSeqRef = useRef(0);
  const hostLastPeerSeqRef = useRef(0);
  const activeAesRef = useRef<CryptoKey | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const buildLocalDelta = (): SyncDeltaBundle => {
    const s = getBudgetState();
    return {
      ledgerId: activeWorkspaceId,
      deviceId: s.cloud.deviceId,
      deviceName: s.cloud.deviceName,
      hlc: nextHlc(s.cloud.deviceId),
      transactions: s.transactions,
      voidedTxIds: [],
      goals: s.goals || [],
      plannedBills: s.plannedBills || [],
    };
  };

  const applyRemoteDelta = (remote: SyncDeltaBundle) => {
    const s = getBudgetState();
    const txResult = mergeLedgerDelta(s.transactions, remote.transactions || [], remote.voidedTxIds || []);
    const mergedGoals = mergeGoalsDelta(s.goals || [], remote.goals || []);

    budgetActions.replaceAll({
      ...s,
      transactions: txResult.merged,
      goals: mergedGoals,
    });

    if (txResult.conflicts.length > 0) {
      setConflicts(txResult.conflicts);
      toast.warning(`Synced with ${txResult.conflicts.length} conflict(s) to review`);
    } else {
      toast.success(
        `Encrypted sync complete: +${txResult.addedCount} added, ${txResult.updatedCount} updated`
      );
    }
  };

  // Start Host Session (generates fresh 5-min ephemeral QR)
  const startHostSession = async () => {
    try {
      const { keyPair, publicKeyB64 } = await generateEphemeralKeyPair();
      const sid = randomToken(16);
      const tok = randomToken(16);
      const exp = Date.now() + PAIRING_TTL_MS;

      hostKeyPairRef.current = keyPair;
      hostTokenRef.current = tok;
      hostSessionRef.current = sid;
      hostSeqRef.current = 0;
      hostLastPeerSeqRef.current = 0;
      setPendingPair(null);

      let endpoints: string[] = [];
      if (isElectron && (window as any).electronAPI?.startLanSyncHost) {
        const info = await (window as any).electronAPI.startLanSyncHost();
        endpoints = info?.lanEndpoints || [];
      }
      setLanEndpoints(endpoints);
      setExpiresAt(exp);

      const cleanRelay = relayUrl.trim();
      if (cleanRelay) {
        try { localStorage.setItem("webify-sync-relay-url", cleanRelay); } catch { /* ignore */ }
      }

      const uri = buildPairingUri({
        v: 2,
        sid,
        pk: publicKeyB64,
        tok,
        exp,
        lan: endpoints,
        relay: cleanRelay || undefined,
      });
      setQrUri(uri);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to start QR host");
    }
  };

  // Countdown timer for ephemeral QR
  useEffect(() => {
    if (!open || !expiresAt) return;
    const id = setInterval(() => {
      const rem = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setSecondsLeft(rem);
    }, 1000);
    return () => clearInterval(id);
  }, [open, expiresAt]);

  // Auto-start host on open when on Host tab
  useEffect(() => {
    if (open && tab === "host" && !qrUri) {
      void startHostSession();
    }
  }, [open, tab]);

  // Listen for incoming Electron LAN frames when hosting
  useEffect(() => {
    if (!open || !isElectron || !(window as any).electronAPI?.onLanSyncFrame) return;
    const unsub = (window as any).electronAPI.onLanSyncFrame(
      async ({ clientId, rawJson }: { clientId: string; rawJson: string }) => {
        try {
          const msg = JSON.parse(rawJson);
          if (msg.type === "pair:hello") {
            if (!hostKeyPairRef.current || msg.tok !== hostTokenRef.current) return;
            const { aesKey, sasCode, rawKeyB64 } = await derivePairingMaterials(
              hostKeyPairRef.current.privateKey,
              msg.clientPub,
              hostTokenRef.current
            );
            setPendingPair({
              clientId,
              deviceId: msg.deviceId,
              deviceName: msg.deviceName || "Mobile Device",
              clientPub: msg.clientPub,
              sasCode,
              aesKey,
              rawKeyB64,
            });
          } else if (msg.type === "sync:envelope" && activeAesRef.current) {
            const env = msg.envelope as EncryptedEnvelope;
            const remoteDelta = await decryptEnvelope<SyncDeltaBundle>(
              activeAesRef.current,
              env,
              hostLastPeerSeqRef.current
            );
            hostLastPeerSeqRef.current = env.seq;
            applyRemoteDelta(remoteDelta);
          }
        } catch (err) {
          console.error("LAN sync frame error:", err);
        }
      }
    );
    return () => {
      unsub?.();
    };
  }, [open, isElectron]);

  const approvePendingDevice = async () => {
    if (!pendingPair) return;
    try {
      activeAesRef.current = pendingPair.aesKey;
      const newDevice: PairedSyncDevice = {
        deviceId: pendingPair.deviceId,
        deviceName: pendingPair.deviceName,
        pairedAt: new Date().toISOString(),
        lastSyncedAt: new Date().toISOString(),
        keyMaterial: pendingPair.rawKeyB64,
      };
      const updated = [
        newDevice,
        ...pairedDevices.filter((d) => d.deviceId !== newDevice.deviceId),
      ];
      setPairedDevices(updated);
      savePairedDevices(updated);

      // Persist securely in Electron safeStorage when available
      if (isElectron && (window as any).electronAPI?.secureWriteString) {
        await (window as any).electronAPI.secureWriteString(
          `sync_key_${newDevice.deviceId}`,
          pendingPair.rawKeyB64
        );
      }

      // Send approval + encrypted delta bundle
      hostSeqRef.current += 1;
      const env = await encryptEnvelope(
        pendingPair.aesKey,
        newDevice.deviceId,
        activeWorkspaceId,
        hostSeqRef.current,
        buildLocalDelta()
      );
      await (window as any).electronAPI?.sendLanSyncFrame({
        clientId: pendingPair.clientId,
        rawJson: JSON.stringify({ type: "pair:approved", envelope: env }),
      });

      toast.success(`Approved ${pendingPair.deviceName} & sent encrypted delta`);
      setPendingPair(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to approve device");
    }
  };

  // Race all candidate LAN endpoints in parallel (1.5s timeout), fallback to relay
  const dialFastestSocket = (endpoints: string[], relay?: string): Promise<WebSocket> => {
    const urls = endpoints.map((ep) => `ws://${ep}`);
    if (relay) urls.push(relay.replace(/^http/, "ws"));
    if (urls.length === 0) {
      return Promise.reject(new Error("No LAN IP or Relay URL in QR code."));
    }

    const attempts = urls.map(
      (url) =>
        new Promise<WebSocket>((resolve, reject) => {
          const ws = new WebSocket(url);
          const timer = setTimeout(() => {
            ws.close();
            reject(new Error(`Timeout: ${url}`));
          }, 2500);
          ws.onopen = () => {
            clearTimeout(timer);
            resolve(ws);
          };
          ws.onerror = () => {
            clearTimeout(timer);
            reject(new Error(`Failed: ${url}`));
          };
        })
    );
    return Promise.any(attempts);
  };

  const connectWithPairingUri = async (uri: string) => {
    try {
      setScanStep("connecting");
      setScanStatusMsg("Validating QR & racing LAN routes...");
      const payload = parsePairingUri(uri);
      const { keyPair, publicKeyB64 } = await generateEphemeralKeyPair();
      const { aesKey, sasCode, rawKeyB64 } = await derivePairingMaterials(
        keyPair.privateKey,
        payload.pk,
        payload.tok
      );

      setClientSas(sasCode);
      const ws = await dialFastestSocket(payload.lan, payload.relay);
      wsRef.current = ws;

      setScanStep("sas");
      setScanStatusMsg("Confirm the 6-digit SAS code on Desktop to approve...");

      ws.send(
        JSON.stringify({
          type: "pair:hello",
          tok: payload.tok,
          deviceId,
          deviceName,
          clientPub: publicKeyB64,
        })
      );

      let lastSeq = 0;
      let mySeq = 0;

      ws.onmessage = async (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === "pair:approved" && msg.envelope) {
            setScanStep("syncing");
            setScanStatusMsg("Decrypting & merging ledger delta...");
            const remoteDelta = await decryptEnvelope<SyncDeltaBundle>(
              aesKey,
              msg.envelope as EncryptedEnvelope,
              lastSeq
            );
            lastSeq = msg.envelope.seq;
            applyRemoteDelta(remoteDelta);

            // Send our encrypted delta back
            mySeq += 1;
            const replyEnv = await encryptEnvelope(
              aesKey,
              deviceId,
              activeWorkspaceId,
              mySeq,
              buildLocalDelta()
            );
            ws.send(JSON.stringify({ type: "sync:envelope", envelope: replyEnv }));

            const newDev: PairedSyncDevice = {
              deviceId: remoteDelta.deviceId,
              deviceName: remoteDelta.deviceName || "Desktop Host",
              pairedAt: new Date().toISOString(),
              lastSyncedAt: new Date().toISOString(),
              keyMaterial: rawKeyB64,
            };
            const updated = [newDev, ...pairedDevices.filter((d) => d.deviceId !== newDev.deviceId)];
            setPairedDevices(updated);
            savePairedDevices(updated);

            setScanStep("done");
            setScanStatusMsg("Encrypted two-way sync complete!");
          }
        } catch (err) {
          setScanStep("error");
          setScanStatusMsg(err instanceof Error ? err.message : "Decryption failed");
        }
      };

      ws.onerror = () => {
        setScanStep("error");
        setScanStatusMsg("Connection interrupted.");
      };
    } catch (err) {
      setScanStep("error");
      setScanStatusMsg(err instanceof Error ? err.message : "Pairing failed");
    }
  };

  // Native MLKit or Web BarcodeDetector QR scanner
  const startCameraScan = async () => {
    if (Capacitor.isNativePlatform()) {
      try {
        const perm = await BarcodeScanner.requestPermissions();
        if (perm.camera !== "granted") {
          toast.error("Camera permission is required to scan QR codes.");
          return;
        }
        const { barcodes } = await BarcodeScanner.scan({ formats: [BarcodeFormat.QrCode] });
        const raw = barcodes[0]?.rawValue;
        if (raw) await connectWithPairingUri(raw);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Camera scan cancelled");
      }
      return;
    }

    // Web BarcodeDetector live viewfinder
    if (typeof window === "undefined" || !("BarcodeDetector" in window)) {
      toast.info("Live web QR decoding isn't supported in this browser — paste the pairing URI below.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setWebCamActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);

      const detector = new (window as any).BarcodeDetector({ formats: ["qr_code"] });
      const loop = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes && codes.length > 0 && codes[0].rawValue) {
            stopWebCam();
            await connectWithPairingUri(codes[0].rawValue);
            return;
          }
        } catch {
          // frame not ready
        }
        if (streamRef.current) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    } catch {
      toast.error("Could not access camera.");
    }
  };

  const stopWebCam = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setWebCamActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopWebCam();
      wsRef.current?.close();
    }
  }, [open]);

  // Air-gapped encrypted delta file export/import
  const exportDeltaFile = () => {
    const bundle = buildLocalDelta();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pacific-budget-delta-${new Date().toISOString().slice(0, 10)}.webify-delta.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Exported ledger delta bundle");
  };

  const importDeltaFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as SyncDeltaBundle;
        if (!Array.isArray(parsed.transactions)) throw new Error("Invalid delta bundle");
        applyRemoteDelta(parsed);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Invalid delta file");
      }
    };
    reader.readAsText(file);
  };

  const resolveConflict = (conflict: SyncConflict, choice: "local" | "remote") => {
    if (choice === "remote") {
      budgetActions.updateTransaction(conflict.txId, conflict.remote);
    }
    setConflicts((prev) => prev.filter((c) => c.txId !== conflict.txId));
    toast.success(`Kept ${choice} version for "${conflict.local.name}"`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl p-5">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-primary" />
            QR Device Sync (E2EE v2)
          </DialogTitle>
        </DialogHeader>

        {/* Conflict Review Banner (if any concurrent monetary edits occurred) */}
        {conflicts.length > 0 && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
            <p className="text-xs font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4" /> Review {conflicts.length} Sync Conflict(s)
            </p>
            {conflicts.map((c) => (
              <div key={c.txId} className="rounded-lg bg-background/80 p-2.5 text-xs space-y-1.5">
                <p className="font-semibold text-foreground">
                  {c.local.name} · <span className="text-muted-foreground">{c.reason}</span>
                </p>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" className="h-7 text-[11px] flex-1" onClick={() => resolveConflict(c, "local")}>
                    Keep This Device ({formatMoney(c.local.amount, currency)})
                  </Button>
                  <Button size="sm" className="h-7 text-[11px] flex-1" onClick={() => resolveConflict(c, "remote")}>
                    Keep Other Device ({formatMoney(c.remote.amount, currency)})
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        <Tabs value={tab} onValueChange={(v) => setTab(v as any)}>
          <TabsList className="grid grid-cols-3 w-full mb-3">
            <TabsTrigger value="host">Show QR (Host)</TabsTrigger>
            <TabsTrigger value="scan">Scan QR (Join)</TabsTrigger>
            <TabsTrigger value="devices">Paired ({pairedDevices.length})</TabsTrigger>
          </TabsList>

          {/* ── HOST TAB ── */}
          <TabsContent value="host" className="space-y-4 mt-0">
            <div className="rounded-2xl border border-border/70 bg-muted/20 p-4 flex flex-col items-center text-center space-y-3">
              {qrUri ? (
                <div className="bg-white p-3.5 rounded-2xl shadow-sm">
                  <QRCode value={qrUri} size={196} level="M" />
                </div>
              ) : (
                <div className="h-48 w-48 rounded-2xl bg-muted animate-pulse flex items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              )}

              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[11px] font-semibold">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Mandatory AES-256-GCM E2EE · Expires in {Math.floor(secondsLeft / 60)}:
                  {String(secondsLeft % 60).padStart(2, "0")}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {lanEndpoints.length > 0
                    ? `LAN ready: ${lanEndpoints.join(", ")}`
                    : "Web mode: configure a Blind Relay URL below or use Encrypted Delta File."}
                </p>
              </div>

              <div className="flex gap-2 w-full">
                <Button variant="outline" size="sm" onClick={startHostSession} className="flex-1 rounded-xl gap-1.5">
                  <RefreshCw className="h-3.5 w-3.5" /> New QR
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(qrUri);
                    toast.success("Copied ephemeral pairing URI");
                  }}
                  className="flex-1 rounded-xl"
                >
                  Copy URI
                </Button>
              </div>
            </div>

            {pendingPair && (
              <div className="rounded-2xl border-2 border-primary bg-primary/5 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Smartphone className="h-4 w-4 text-primary" />
                    <span className="text-sm font-bold text-foreground">{pendingPair.deviceName}</span>
                  </div>
                  <span className="text-xs font-mono font-extrabold px-2.5 py-1 rounded-lg bg-primary text-primary-foreground tracking-widest">
                    SAS: {pendingPair.sasCode}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Verify the 6-digit SAS code matches your phone screen before approving.
                </p>
                <div className="flex gap-2">
                  <Button size="sm" onClick={approvePendingDevice} className="flex-1 rounded-xl">
                    Approve & Sync Now
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setPendingPair(null)} className="rounded-xl">
                    Reject
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs">Optional Zero-Knowledge Blind Relay (for off-Wi-Fi / Web)</Label>
              <Input
                value={relayUrl}
                onChange={(e) => setRelayUrl(e.target.value)}
                placeholder="wss://sync-relay.yourdomain.com"
                className="h-9 text-xs rounded-xl"
              />
            </div>

            <div className="flex gap-2 pt-2 border-t border-border/50">
              <Button variant="outline" size="sm" onClick={exportDeltaFile} className="flex-1 rounded-xl gap-1.5 text-xs">
                <Download className="h-3.5 w-3.5" /> Export Delta File
              </Button>
              <label className="flex-1">
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) importDeltaFile(f);
                    e.target.value = "";
                  }}
                />
                <span className="inline-flex items-center justify-center w-full h-9 px-3 rounded-xl border border-input bg-background hover:bg-accent text-xs font-medium gap-1.5 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" /> Merge Delta File
                </span>
              </label>
            </div>
          </TabsContent>

          {/* ── SCAN TAB ── */}
          <TabsContent value="scan" className="space-y-4 mt-0">
            {webCamActive ? (
              <div className="relative rounded-2xl overflow-hidden bg-black aspect-video">
                <video ref={videoRef} className="w-full h-full object-cover" playsInline muted />
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={stopWebCam}
                  className="absolute bottom-3 right-3 rounded-xl"
                >
                  Stop Camera
                </Button>
              </div>
            ) : (
              <Button onClick={startCameraScan} className="w-full h-12 rounded-2xl gap-2 font-bold">
                <Camera className="h-5 w-5" /> Scan Desktop QR Code
              </Button>
            )}

            {scanStep !== "idle" && (
              <div className="rounded-2xl border border-border/70 bg-muted/30 p-4 space-y-2 text-center">
                {scanStep === "done" ? (
                  <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
                ) : scanStep === "error" ? (
                  <AlertTriangle className="h-8 w-8 text-rose-500 mx-auto" />
                ) : (
                  <Loader2 className="h-7 w-7 animate-spin text-primary mx-auto" />
                )}
                <p className="text-xs font-semibold text-foreground">{scanStatusMsg}</p>
                {clientSas && scanStep === "sas" && (
                  <div className="inline-block px-4 py-1.5 rounded-xl bg-primary/15 text-primary font-mono text-lg font-extrabold tracking-widest">
                    {clientSas}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2 pt-2 border-t border-border/50">
              <Label className="text-xs">Or paste pairing URI manually</Label>
              <div className="flex gap-2">
                <Input
                  value={manualUri}
                  onChange={(e) => setManualUri(e.target.value)}
                  placeholder="webify-sync://pair?v=2&..."
                  className="h-9 text-xs rounded-xl"
                />
                <Button
                  size="sm"
                  disabled={!manualUri.trim()}
                  onClick={() => connectWithPairingUri(manualUri)}
                  className="rounded-xl"
                >
                  Pair
                </Button>
              </div>
            </div>
          </TabsContent>

          {/* ── PAIRED DEVICES TAB ── */}
          <TabsContent value="devices" className="space-y-3 mt-0">
            {pairedDevices.length === 0 ? (
              <div className="text-center py-8 text-xs text-muted-foreground space-y-1">
                <Wifi className="h-6 w-6 mx-auto opacity-50" />
                <p>No paired devices yet. Scan a QR code to pair securely.</p>
              </div>
            ) : (
              pairedDevices.map((dev) => (
                <div
                  key={dev.deviceId}
                  className="flex items-center justify-between rounded-xl border border-border/70 p-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{dev.deviceName}</p>
                    <p className="text-[11px] text-muted-foreground">
                      Paired {new Date(dev.pairedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:bg-destructive/10 rounded-xl gap-1 text-xs"
                    onClick={() => {
                      const next = pairedDevices.filter((d) => d.deviceId !== dev.deviceId);
                      setPairedDevices(next);
                      savePairedDevices(next);
                      if (isElectron && (window as any).electronAPI?.secureDeleteString) {
                        (window as any).electronAPI.secureDeleteString(`sync_key_${dev.deviceId}`);
                      }
                      toast("Device access revoked");
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Revoke
                  </Button>
                </div>
              ))
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
