import { useState, useEffect, useCallback, useRef } from "react";
import { useBudget, budgetActions } from "@/lib/budget-store";
import { useSecurityStore } from "@/lib/security-store";
import {
  Lock,
  Fingerprint,
  RefreshCw,
  AlertTriangle,
  ShieldCheck,
  Mail,
  HelpCircle,
  Eye,
  EyeOff,
  Trash2,
} from "lucide-react";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Input } from "@/components/ui/input";
import { NativeBiometric } from "@capgo/capacitor-native-biometric";
import { Capacitor } from "@capacitor/core";
import { hashPin } from "@/lib/utils";
import { verifySecurityAnswer } from "@/lib/security-crypto";
import { getAccessToken, getUserEmail } from "@/lib/google-drive";
import { t } from "@/lib/i18n";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

const ENV_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? "";
const ENV_DESKTOP_CLIENT_ID = (import.meta.env.VITE_GOOGLE_DESKTOP_CLIENT_ID as string | undefined)?.trim() ?? "";

function getAutoLockMs(timeout: string): number {
  switch (timeout) {
    case "immediately": return 0;
    case "1m": return 60 * 1000;
    case "5m": return 5 * 60 * 1000;
    case "15m": return 15 * 60 * 1000;
    case "30m": return 30 * 60 * 1000;
    default: return Infinity;
  }
}

export function AppLock({ children }: { children: React.ReactNode }) {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const masterPin = useSecurityStore((s) => s.appLockPin);
  const securityQuestion = useSecurityStore((s) => s.securityQuestion);
  const securityAnswerHash = useSecurityStore((s) => s.securityAnswerHash);
  const securitySalt = useSecurityStore((s) => s.securitySalt);
  const biometricsEnabled = useSecurityStore((s) => s.biometricsEnabled);
  const autoLockTimeout = useSecurityStore((s) => s.autoLockTimeout);
  const googleRecoveryEnabled = useSecurityStore((s) => s.googleRecoveryEnabled);
  const antiBruteForceLimit = useSecurityStore((s) => s.antiBruteForceLimit);
  const failedAttempts = useSecurityStore((s) => s.failedAttempts);
  const lockoutUntil = useSecurityStore((s) => s.lockoutUntil);

  const recordFailedAttempt = useSecurityStore((s) => s.recordFailedAttempt);
  const clearLockout = useSecurityStore((s) => s.clearLockout);
  const clearPinAndSecurity = useSecurityStore((s) => s.clearPinAndSecurity);
  const setMasterPin = useSecurityStore((s) => s.setAppLockPin);

  const connectedEmail = useBudget((s) => s.cloud?.connectedEmail);
  const googleClientId = useBudget((s) => s.cloud?.googleClientId);

  const [isLocked, setIsLocked] = useState(false);
  const [pin, setPin] = useState("");
  const [error, setError] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [timeLeft, setTimeLeft] = useState(0);

  // Recovery dialog states
  const [isRecoveryOpen, setIsRecoveryOpen] = useState(false);
  const [recoveryAnswer, setRecoveryAnswer] = useState("");
  const [showRecoveryAnswer, setShowRecoveryAnswer] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [isGoogleVerifying, setIsGoogleVerifying] = useState(false);
  const [isConfirmWipeOpen, setIsConfirmWipeOpen] = useState(false);

  const lastActivityRef = useRef<number>(Date.now());
  const hiddenTimestampRef = useRef<number | null>(null);

  // ── Lockout Countdown Timer ─────────────────────────────────────────────
  useEffect(() => {
    if (lockoutUntil) {
      const updateTimer = () => {
        const remaining = Math.ceil((lockoutUntil - Date.now()) / 1000);
        if (remaining <= 0) {
          clearLockout();
          setTimeLeft(0);
        } else {
          setTimeLeft(remaining);
        }
      };
      updateTimer();
      const interval = setInterval(updateTimer, 1000);
      return () => clearInterval(interval);
    } else {
      setTimeLeft(0);
    }
  }, [lockoutUntil, clearLockout]);

  // ── Initial Mount Lock ──────────────────────────────────────────────────
  useEffect(() => {
    if (!initialized) {
      if (masterPin) setIsLocked(true);
      setInitialized(true);
    }
  }, [masterPin, initialized]);

  // ── Biometric Unlock on Lock Screen ─────────────────────────────────────
  const handleBiometricUnlock = useCallback(async () => {
    if (!Capacitor.isNativePlatform()) return;
    try {
      const result = await NativeBiometric.isAvailable();
      if (!result.isAvailable) return;

      await NativeBiometric.verifyIdentity({
        reason: "Unlock Pacific Budget",
        title: "Unlock App",
      });

      setIsLocked(false);
      setPin("");
      setError(false);
      clearLockout();
    } catch (e) {
      console.error("Biometric error", e);
    }
  }, [clearLockout]);

  useEffect(() => {
    if (isLocked && biometricsEnabled) {
      handleBiometricUnlock();
    }
  }, [isLocked, biometricsEnabled, handleBiometricUnlock]);

  // ── Inactivity & Visibility Auto-Lock ────────────────────────────────────
  useEffect(() => {
    if (!masterPin || autoLockTimeout === "never") return;

    const timeoutMs = getAutoLockMs(autoLockTimeout);

    const markActivity = () => {
      lastActivityRef.current = Date.now();
    };

    window.addEventListener("pointerdown", markActivity, { passive: true });
    window.addEventListener("keydown", markActivity, { passive: true });
    window.addEventListener("touchstart", markActivity, { passive: true });
    window.addEventListener("scroll", markActivity, { passive: true });

    const inactivityInterval = setInterval(() => {
      if (!isLocked && timeoutMs < Infinity) {
        if (Date.now() - lastActivityRef.current >= timeoutMs) {
          setIsLocked(true);
          setPin("");
        }
      }
    }, 10000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenTimestampRef.current = Date.now();
        if (autoLockTimeout === "immediately" && !isLocked) {
          setIsLocked(true);
          setPin("");
        }
      } else if (document.visibilityState === "visible" && !isLocked) {
        if (hiddenTimestampRef.current && timeoutMs < Infinity) {
          const elapsed = Date.now() - hiddenTimestampRef.current;
          if (elapsed >= timeoutMs) {
            setIsLocked(true);
            setPin("");
          }
        }
        hiddenTimestampRef.current = null;
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("pointerdown", markActivity);
      window.removeEventListener("keydown", markActivity);
      window.removeEventListener("touchstart", markActivity);
      window.removeEventListener("scroll", markActivity);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      clearInterval(inactivityInterval);
    };
  }, [masterPin, autoLockTimeout, isLocked]);

  // ── PIN Complete Handler ────────────────────────────────────────────────
  const handlePinComplete = async (val: string) => {
    if (lockoutUntil && Date.now() < lockoutUntil) return;

    const hashed = await hashPin(val);

    if (hashed === masterPin) {
      setIsLocked(false);
      setPin("");
      setError(false);
      clearLockout();
      lastActivityRef.current = Date.now();
    } else {
      const { locked } = recordFailedAttempt();
      if (locked) {
        setPin("");
      } else {
        setError(true);
        setPin("");
        setTimeout(() => setError(false), 2000);
      }
    }
  };

  // ── Security Question Answer Verification ──────────────────────────────
  const handleVerifyQuestionAnswer = async () => {
    if (!securityAnswerHash || !securitySalt) {
      setRecoveryError("No security answer is configured for this account.");
      return;
    }

    if (!recoveryAnswer.trim()) {
      setRecoveryError("Please enter your security answer.");
      return;
    }

    const isMatch = await verifySecurityAnswer(recoveryAnswer, securitySalt, securityAnswerHash);
    if (isMatch) {
      clearPinAndSecurity();
      budgetActions.setAppLockPin(null);
      setIsLocked(false);
      setPin("");
      setRecoveryAnswer("");
      setRecoveryError(null);
      setIsRecoveryOpen(false);
      toast.success(t("lock.recoverySuccess", appLanguage));
    } else {
      recordFailedAttempt();
      setRecoveryError(t("lock.incorrectAnswer", appLanguage));
    }
  };

  // ── Google Account Verification Recovery ────────────────────────────────
  const handleGoogleRecovery = async () => {
    const isElectron = typeof window !== "undefined" && !!(window as any).electronAPI?.isElectron;
    const clientId = googleClientId?.trim() || (isElectron ? ENV_DESKTOP_CLIENT_ID : ENV_CLIENT_ID);

    if (!clientId) {
      toast.error("No Google Client ID configured for cloud recovery.");
      return;
    }

    setIsGoogleVerifying(true);
    try {
      const token = await getAccessToken(clientId, { forceRefresh: false });
      if (!token) {
        toast.error("Google sign-in was cancelled or failed.");
        setIsGoogleVerifying(false);
        return;
      }

      const email = await getUserEmail(token);
      if (connectedEmail && email && email.toLowerCase() !== connectedEmail.toLowerCase()) {
        toast.error(`Account mismatch: Please sign in with ${connectedEmail}`);
        setIsGoogleVerifying(false);
        return;
      }

      // Reset PIN and unlock
      clearPinAndSecurity();
      budgetActions.setAppLockPin(null);
      setIsLocked(false);
      setPin("");
      setIsRecoveryOpen(false);
      toast.success(t("lock.recoverySuccess", appLanguage));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Google recovery failed.");
    } finally {
      setIsGoogleVerifying(false);
    }
  };

  // ── Biometric Reset Recovery ────────────────────────────────────────────
  const handleBiometricReset = async () => {
    if (!Capacitor.isNativePlatform()) return;
    try {
      const result = await NativeBiometric.isAvailable();
      if (!result.isAvailable) return;

      await NativeBiometric.verifyIdentity({
        reason: "Reset PIN for Pacific Budget",
        title: "Confirm Identity",
      });

      clearPinAndSecurity();
      budgetActions.setAppLockPin(null);
      setIsLocked(false);
      setPin("");
      setIsRecoveryOpen(false);
      toast.success("Biometrics verified. Master PIN has been reset.");
    } catch (e) {
      console.error("Biometric recovery error", e);
    }
  };

  // ── Destructive Factory Wipe (Ultimate Fallback) ─────────────────────────
  const handlePerformDestructiveWipe = () => {
    // Erase all local state
    budgetActions.resetData({
      allTransactions: true,
      incomeTransactions: true,
      expenseTransactions: true,
      vatTransactions: true,
      categories: true,
      settings: true,
    });
    clearPinAndSecurity();
    budgetActions.setAppLockPin(null);
    setIsLocked(false);
    setPin("");
    setIsConfirmWipeOpen(false);
    setIsRecoveryOpen(false);
    toast.info("All local budget data has been erased. App reset to factory defaults.");
  };

  if (!isLocked) {
    return <>{children}</>;
  }

  const effectiveClientId = googleClientId?.trim() || ENV_CLIENT_ID || ENV_DESKTOP_CLIENT_ID;
  const canUseGoogleRecovery = googleRecoveryEnabled && !!effectiveClientId;
  const hasSecurityQuestion = !!(securityQuestion && securityAnswerHash);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background p-4 animate-in fade-in zoom-in-95 duration-200">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary mb-6 shadow-sm border border-primary/20">
        <Lock className="h-7 w-7" />
      </div>

      <h2 className="text-xl font-semibold mb-1 text-foreground tracking-tight">App Locked</h2>
      <p className="text-muted-foreground text-xs mb-8 text-center max-w-[260px]">
        Enter your 4-digit Master PIN to access Pacific Budget.
      </p>

      <div className="mb-6">
        {lockoutUntil && timeLeft > 0 ? (
          <div className="text-center bg-destructive/10 border border-destructive/20 rounded-xl p-4 max-w-xs animate-in fade-in">
            <p className="text-destructive font-semibold text-sm mb-1">Too many failed attempts</p>
            <p className="text-muted-foreground text-xs">Try again in {timeLeft} seconds.</p>
          </div>
        ) : (
          <InputOTP
            maxLength={4}
            value={pin}
            onChange={(v) => {
              setPin(v);
              setError(false);
            }}
            onComplete={handlePinComplete}
            autoFocus
            disabled={!!lockoutUntil}
          >
            <InputOTPGroup className="gap-2">
              <InputOTPSlot index={0} className={error ? "border-destructive text-destructive" : ""} />
              <InputOTPSlot index={1} className={error ? "border-destructive text-destructive" : ""} />
              <InputOTPSlot index={2} className={error ? "border-destructive text-destructive" : ""} />
              <InputOTPSlot index={3} className={error ? "border-destructive text-destructive" : ""} />
            </InputOTPGroup>
          </InputOTP>
        )}
      </div>

      {error && !lockoutUntil && (
        <p className="text-destructive text-xs font-medium mb-3 animate-in fade-in">
          Incorrect PIN. Please try again.
        </p>
      )}

      {/* Biometrics Quick Action */}
      {biometricsEnabled && Capacitor.isNativePlatform() && (
        <Button
          variant="ghost"
          size="sm"
          onClick={handleBiometricUnlock}
          className="mt-4 flex items-center gap-2 text-primary hover:text-primary/90 text-xs font-medium"
        >
          <Fingerprint className="h-4 w-4" />
          Use Fingerprint / Face ID
        </Button>
      )}

      {/* ── Secure Recovery Dialog Trigger ───────────────────────────── */}
      <Button
        id="forgot-pin-btn"
        variant="link"
        size="sm"
        onClick={() => {
          setRecoveryAnswer("");
          setRecoveryError(null);
          setIsRecoveryOpen(true);
        }}
        className="mt-6 text-[11px] text-muted-foreground underline underline-offset-4 hover:text-foreground transition-colors h-auto p-0"
      >
        Forgot PIN?
      </Button>

      {/* ── Main Recovery Modal ───────────────────────────────────────── */}
      <AlertDialog open={isRecoveryOpen} onOpenChange={setIsRecoveryOpen}>
        <AlertDialogContent className="max-w-md rounded-2xl max-h-[90vh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              {t("lock.forgotPinTitle", appLanguage)}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground">
              Choose an authenticated verification method below to reset your PIN.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="flex flex-col gap-4 my-2">
            {/* Primary Method: Security Question */}
            {hasSecurityQuestion ? (
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-3.5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                  <HelpCircle className="h-4 w-4" />
                  <span>Security Question</span>
                </div>
                <p className="text-xs text-foreground font-medium bg-background/80 p-2.5 rounded-lg border border-border/60">
                  &ldquo;{securityQuestion}&rdquo;
                </p>

                <div className="relative">
                  <Input
                    type={showRecoveryAnswer ? "text" : "password"}
                    className="text-xs h-9 rounded-xl pr-10 bg-background"
                    placeholder={t("lock.answerPlaceholder", appLanguage)}
                    value={recoveryAnswer}
                    onChange={(e) => {
                      setRecoveryAnswer(e.target.value);
                      setRecoveryError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleVerifyQuestionAnswer();
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-1 top-1 h-7 w-7 text-muted-foreground hover:text-foreground"
                    onClick={() => setShowRecoveryAnswer(!showRecoveryAnswer)}
                    aria-label={showRecoveryAnswer ? "Hide answer" : "Show answer"}
                  >
                    {showRecoveryAnswer ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </Button>
                </div>

                {recoveryError && (
                  <p className="text-[11px] text-destructive font-medium bg-destructive/10 p-2 rounded-lg border border-destructive/20">
                    {recoveryError}
                  </p>
                )}

                <Button
                  size="sm"
                  className="w-full text-xs h-9 font-semibold rounded-xl"
                  onClick={handleVerifyQuestionAnswer}
                  disabled={!recoveryAnswer.trim()}
                >
                  {t("lock.verifyAnswer", appLanguage)}
                </Button>
              </div>
            ) : (
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-600 dark:text-amber-400">
                <p className="font-semibold mb-0.5">No Security Question Configured</p>
                <p className="text-[11px] text-muted-foreground">
                  No recovery question was set for this PIN. Please use Google Account verification, device biometrics, or factory data reset.
                </p>
              </div>
            )}

            {/* Alternative Method: Google Account Verification */}
            {canUseGoogleRecovery && (
              <Button
                variant="outline"
                className="justify-start gap-2.5 h-11 text-xs font-medium rounded-xl border-border/80 hover:bg-muted/70"
                onClick={handleGoogleRecovery}
                disabled={isGoogleVerifying}
              >
                <Mail className="h-4 w-4 text-primary shrink-0" />
                <div className="text-left min-w-0">
                  <p className="font-semibold text-foreground">
                    {isGoogleVerifying ? "Verifying Google Account..." : "Sign in with Google Account"}
                  </p>
                  <p className="text-[10px] text-muted-foreground truncate">
                    {connectedEmail ? `Verify identity as ${connectedEmail}` : "Verify identity via Google OAuth"}
                  </p>
                </div>
              </Button>
            )}

            {/* Alternative Method: Native Biometrics */}
            {Capacitor.isNativePlatform() && (
              <Button
                variant="outline"
                className="justify-start gap-2.5 h-11 text-xs font-medium rounded-xl border-border/80 hover:bg-muted/70"
                onClick={handleBiometricReset}
              >
                <Fingerprint className="h-4 w-4 text-primary shrink-0" />
                <div className="text-left min-w-0">
                  <p className="font-semibold text-foreground">Verify via Device Biometrics</p>
                  <p className="text-[10px] text-muted-foreground">Fingerprint / Face ID confirmation</p>
                </div>
              </Button>
            )}

            {/* Destructive Factory Wipe Fallback Option */}
            <div className="pt-2 border-t border-border/50">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsConfirmWipeOpen(true)}
                className="w-full text-xs text-destructive hover:bg-destructive/10 hover:text-destructive flex items-center justify-center gap-1.5 h-9 font-medium"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Forgotten All Credentials? Wipe Data &amp; Reset
              </Button>
            </div>
          </div>

          <AlertDialogFooter className="pt-2 border-t border-border/50">
            <AlertDialogCancel
              onClick={() => setIsRecoveryOpen(false)}
              className="rounded-xl text-xs h-9 w-full sm:w-auto"
            >
              Cancel
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Confirm Destructive Factory Data Wipe Alert ─────────────────── */}
      <AlertDialog open={isConfirmWipeOpen} onOpenChange={setIsConfirmWipeOpen}>
        <AlertDialogContent className="max-w-sm rounded-2xl border-destructive/40">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold text-destructive flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              {t("lock.wipeDataTitle", appLanguage)}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground space-y-2">
              <span>{t("lock.wipeDataDesc", appLanguage)}</span>
            </AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter className="flex-col sm:flex-row gap-2 pt-2 border-t border-border/50">
            <AlertDialogCancel
              onClick={() => setIsConfirmWipeOpen(false)}
              className="rounded-xl text-xs h-9"
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              id="confirm-destructive-wipe-btn"
              onClick={handlePerformDestructiveWipe}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-xl text-xs h-9 font-semibold"
            >
              {t("lock.confirmWipe", appLanguage)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
