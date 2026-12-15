import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ShieldCheck, Lock, HardDrive, Camera, Mic, KeyRound, ExternalLink } from "lucide-react";

interface PrivacyPolicyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function PrivacyPolicyDialog({ open, onOpenChange }: PrivacyPolicyDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="!left-0 !translate-x-0 !bottom-0 !top-auto !translate-y-0 !rounded-b-none !rounded-t-[32px] w-full max-w-none sm:!left-[50%] sm:!translate-x-[-50%] sm:!bottom-auto sm:!top-[50%] sm:!translate-y-[-50%] sm:!rounded-2xl sm:w-[calc(100vw-2rem)] sm:max-w-[560px] max-h-[95dvh] sm:max-h-[85vh] p-5 sm:p-6 border-0 shadow-2xl flex flex-col">
        <div className="mx-auto mt-[-4px] mb-2 h-1 w-10 rounded-full bg-muted/60 sm:hidden shrink-0" />

        <DialogHeader className="space-y-1.5 shrink-0 text-left">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <DialogTitle className="text-base sm:text-lg font-bold">
                Privacy Policy & Data Safety
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Pacific Budget • 100% Privacy & Local-First Commitment
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <ScrollArea className="flex-1 pr-3 my-3 text-xs leading-relaxed text-muted-foreground space-y-4">
          <div className="space-y-3.5">
            {/* 1. Overview */}
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 text-foreground font-semibold">
                <HardDrive className="h-3.5 w-3.5 text-primary" />
                <span>1. Local-First & Zero-Knowledge Storage</span>
              </div>
              <p>
                Pacific Budget is built on an offline-first architecture. All your accounts, transactions,
                categories, and financial budgets are stored strictly on your local device (IndexedDB / internal device storage).
                We do not maintain a central user database and we never store your email, password, or financial records on our servers.
              </p>
            </div>

            {/* 2. Device Permissions */}
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-foreground font-semibold">
                <Lock className="h-3.5 w-3.5 text-primary" />
                <span>2. Device Permissions & Why We Need Them</span>
              </div>
              <ul className="space-y-2 pl-1">
                <li className="flex items-start gap-2">
                  <Camera className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-foreground">Camera:</strong> Used exclusively to photograph paper receipts for expense tracking and to scan QR pairing codes. Photos are processed locally on your device and are never uploaded to any third-party tracking server.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Mic className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-foreground">Microphone:</strong> Used only when you tap the voice transaction or assistant button to convert spoken amounts into text. Speech recognition runs via your device’s native speech engine.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <KeyRound className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-foreground">Biometrics (Fingerprint / Face Unlock):</strong> Used strictly through Android’s BiometricPrompt to secure your app. Biometric authentication is handled entirely by your phone's hardware security chip.
                  </span>
                </li>
              </ul>
            </div>

            {/* 3. Google Drive Sync */}
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 text-foreground font-semibold">
                <ExternalLink className="h-3.5 w-3.5 text-primary" />
                <span>3. Google Drive Cloud Sync</span>
              </div>
              <p>
                If you optionally choose to link Google Drive, Pacific Budget requests the limited <code className="text-[11px] bg-secondary px-1 py-0.5 rounded font-mono">drive.file</code> scope.
                This scope strictly allows the application to read and write only the budget spreadsheet files that it creates itself.
                Pacific Budget has zero access to any other files or folders in your Google Drive.
              </p>
            </div>

            {/* 4. In-App Purchases */}
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 space-y-1.5">
              <span className="text-foreground font-semibold block">4. In-App Purchases & Payments</span>
              <p>
                Upgrading to Pacific Budget Pro is processed directly through Google Play Billing (and RevenueCat).
                Payment transactions, billing addresses, and payment card details are managed solely by Google Play.
                Pacific Budget does not collect, transmit, or store your payment card details.
              </p>
            </div>

            {/* 5. User Rights & Data Deletion */}
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 space-y-1.5">
              <span className="text-foreground font-semibold block">5. Full Data Control & Deletion</span>
              <p>
                Because you own your data completely, you can export your entire budget to an Excel spreadsheet at any time,
                or erase all local data in one click via Settings &gt; Reset Workspace.
              </p>
            </div>
          </div>
        </ScrollArea>

        <div className="pt-2 border-t flex flex-col sm:flex-row items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3">
            <a
              href="https://pacificbudget.app/privacy"
              target="_blank"
              rel="noreferrer"
              className="text-[11px] text-primary hover:underline flex items-center gap-1 font-medium"
            >
              Web Version <ExternalLink className="h-3 w-3" />
            </a>
            <span className="text-muted-foreground/40">•</span>
            <a
              href="https://pacificbudget.app/terms"
              target="_blank"
              rel="noreferrer"
              className="text-[11px] text-muted-foreground hover:underline flex items-center gap-1 font-medium"
            >
              Terms of Service <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <Button
            size="sm"
            onClick={() => onOpenChange(false)}
            className="w-full sm:w-auto h-8 text-xs font-semibold px-4"
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
