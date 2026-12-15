import React, { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Camera, X, QrCode, Key, Loader2, AlertCircle } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { scanProQrCode } from "@/lib/scanner";
import { verifyProLicense } from "@/lib/crypto-verify";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { useBudget } from "@/lib/budget-store";

interface QrScannerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (token: string) => void;
}

export function QrScannerDialog({ open, onOpenChange, onSuccess }: QrScannerDialogProps) {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [hasCameraError, setHasCameraError] = useState(false);
  const [cameraErrorMessage, setCameraErrorMessage] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [isScanningNative, setIsScanningNative] = useState(false);
  const [manualKey, setManualKey] = useState("");
  const isNative = Capacitor.isNativePlatform();

  // Launch Native MLKit Scanner on open if native platform
  const launchNativeScanner = async () => {
    setIsScanningNative(true);
    try {
      const token = await scanProQrCode();
      if (token) {
        await handleTokenSubmitted(token);
      }
    } catch (err: any) {
      console.warn("Native scanner error:", err);
      setHasCameraError(true);
      setCameraErrorMessage(err?.message || "Camera scanner failed to launch.");
    } finally {
      setIsScanningNative(false);
    }
  };

  useEffect(() => {
    if (open && isNative) {
      launchNativeScanner();
    }
  }, [open, isNative]);

  // Handle Web camera stream initialization for browser/PWA mode
  useEffect(() => {
    if (!open || isNative) return;

    let localStream: MediaStream | null = null;

    async function startCamera() {
      try {
        setHasCameraError(false);
        setCameraErrorMessage("");
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 640 }, height: { ideal: 480 } },
        });
        localStream = mediaStream;
        setStream(mediaStream);
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }
      } catch (err: any) {
        console.warn("Web camera access failed:", err);
        setHasCameraError(true);
        setCameraErrorMessage(
          err.name === "NotAllowedError"
            ? "Camera permission was denied. You can enter your Pro key manually below."
            : "Camera unavailable or insecure connection (HTTPS required)."
        );
      }
    }

    startCamera();

    return () => {
      if (localStream) {
        localStream.getTracks().forEach((t) => t.stop());
      }
      setStream(null);
    };
  }, [open, isNative]);

  const handleTokenSubmitted = async (tokenString: string) => {
    const trimmed = tokenString.trim();
    if (!trimmed) {
      toast.error("Please enter a valid license key or scan a code.");
      return;
    }

    setIsVerifying(true);
    try {
      const isValid = await verifyProLicense(trimmed);
      if (isValid) {
        toast.success("Pro license key verified!");
        onSuccess(trimmed);
        onOpenChange(false);
        setManualKey("");
      } else {
        toast.error("Invalid or unrecognized QR license code.");
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to verify QR license code.");
    } finally {
      setIsVerifying(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleTokenSubmitted(manualKey);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="!left-0 !translate-x-0 !bottom-0 !top-auto !translate-y-0 !rounded-b-none !rounded-t-[32px] w-full max-w-none sm:!left-[50%] sm:!translate-x-[-50%] sm:!bottom-auto sm:!top-[50%] sm:!translate-y-[-50%] sm:!rounded-[28px] sm:w-[calc(100vw-2rem)] sm:max-w-[420px] max-h-[92dvh] overflow-hidden flex flex-col p-0 border-0 shadow-2xl [&>button]:hidden">
        {/* Mobile Drag Handle */}
        <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-muted/60 sm:hidden shrink-0" />

        {/* ── Body ── */}
        <div className="flex-1 overflow-y-auto hide-scrollbar px-5 sm:px-6 pt-3 pb-5 space-y-4">
          <DialogHeader className="text-left space-y-1 border-b border-border/60 pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                  <QrCode className="h-4 w-4" />
                </div>
                <DialogTitle className="text-lg font-extrabold text-foreground tracking-tight">
                  {t("qr.scanTitle", appLanguage)}
                </DialogTitle>
              </div>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="h-8 px-3 rounded-full bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground text-xs font-semibold flex items-center gap-1 shrink-0 transition-colors"
              >
                <X className="h-3.5 w-3.5" />
                {t("qr.close", appLanguage)}
              </button>
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              {t("qr.scanSub", appLanguage)}
            </DialogDescription>
          </DialogHeader>

          {/* ── Native Android / iOS Scanner View ── */}
          {isNative ? (
            <div className="rounded-2xl bg-muted/40 border border-border/60 p-4 text-center space-y-3">
              <div className="h-12 w-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
                <Camera className="h-6 w-6" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-foreground">Camera Barcode Scanner</h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Point your camera at the QR code on your computer screen.
                </p>
              </div>

              {hasCameraError && cameraErrorMessage && (
                <div className="flex items-center gap-2 text-xs text-destructive bg-destructive/10 p-2.5 rounded-lg text-left">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{cameraErrorMessage}</span>
                </div>
              )}

              <Button
                type="button"
                onClick={launchNativeScanner}
                disabled={isScanningNative}
                className="w-full font-semibold gap-2"
              >
                {isScanningNative ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Opening Camera...
                  </>
                ) : (
                  <>
                    <Camera className="h-4 w-4" />
                    Launch Camera Scanner
                  </>
                )}
              </Button>
            </div>
          ) : (
            /* ── Viewfinder Camera Section (Browser / Web Mode) ── */
            <div className="relative w-full aspect-square rounded-2xl bg-black overflow-hidden border border-border/60 flex items-center justify-center">
              {!hasCameraError ? (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />

                  {/* Viewfinder Target Square */}
                  <div className="absolute inset-0 flex items-center justify-center p-8 pointer-events-none">
                    <div className="relative w-full h-full border-2 border-primary/80 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.5)] flex items-center justify-center">
                      {/* Laser line animation */}
                      <div className="absolute left-0 right-0 h-0.5 bg-emerald-400 shadow-[0_0_12px_#34d399] animate-[bounce_2s_infinite]" />
                      
                      {/* Corner Reticles */}
                      <div className="absolute top-0 left-0 w-4 h-4 border-t-4 border-l-4 border-emerald-400 rounded-tl-sm" />
                      <div className="absolute top-0 right-0 w-4 h-4 border-t-4 border-r-4 border-emerald-400 rounded-tr-sm" />
                      <div className="absolute bottom-0 left-0 w-4 h-4 border-b-4 border-l-4 border-emerald-400 rounded-bl-sm" />
                      <div className="absolute bottom-0 right-0 w-4 h-4 border-b-4 border-r-4 border-emerald-400 rounded-br-sm" />
                    </div>
                  </div>
                </>
              ) : (
                <div className="p-6 text-center text-white space-y-3">
                  <Camera className="h-10 w-10 mx-auto text-muted-foreground opacity-60" />
                  <div className="text-xs font-semibold">Camera Access Unavailable</div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {cameraErrorMessage || "Position camera over desktop QR code, or enter key below."}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ── Manual Key Entry Fallback ── */}
          <form onSubmit={handleManualSubmit} className="space-y-2 pt-1 border-t border-border/40">
            <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <Key className="h-3.5 w-3.5 text-muted-foreground" />
              {t("qr.manualKey", appLanguage)}
            </label>
            <div className="flex gap-2">
              <Input
                value={manualKey}
                onChange={(e) => setManualKey(e.target.value)}
                placeholder={t("qr.pastePlaceholder", appLanguage)}
                className="text-xs font-mono flex-1"
                disabled={isVerifying}
              />
              <Button type="submit" size="sm" disabled={isVerifying || !manualKey.trim()}>
                {isVerifying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("qr.verify", appLanguage)}
              </Button>
            </div>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
