import { memo, useState } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useBudget, budgetActions } from "@/lib/budget-store";
import { useSecurityStore, type AutoLockTimeout, type AntiBruteForceLimit } from "@/lib/security-store";
import { hashPin } from "@/lib/utils";
import {
  generateSalt,
  hashSecurityAnswer,
  PRESET_SECURITY_QUESTIONS,
} from "@/lib/security-crypto";
import { t } from "@/lib/i18n";
import {
  Eye,
  EyeOff,
  ShieldCheck,
  ShieldAlert,
  Lock,
  KeyRound,
  HelpCircle,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";

export const SecurityPanel = memo(function SecurityPanel() {
  const appLanguage = useBudget((s) => s.appLanguage || "en-US");
  const hideSettingsDescriptions = useBudget((s) => s.hideSettingsDescriptions);

  const appLockPin = useSecurityStore((s) => s.appLockPin);
  const securityQuestion = useSecurityStore((s) => s.securityQuestion);
  const securitySalt = useSecurityStore((s) => s.securitySalt);
  const biometricsEnabled = useSecurityStore((s) => s.biometricsEnabled);
  const autoLockTimeout = useSecurityStore((s) => s.autoLockTimeout);
  const googleRecoveryEnabled = useSecurityStore((s) => s.googleRecoveryEnabled);
  const antiBruteForceLimit = useSecurityStore((s) => s.antiBruteForceLimit);
  const exportEncryptedBackup = useSecurityStore((s) => s.exportEncryptedBackup);

  const setSecurityCredentials = useSecurityStore((s) => s.setSecurityCredentials);
  const clearPinAndSecurity = useSecurityStore((s) => s.clearPinAndSecurity);
  const setBiometrics = useSecurityStore((s) => s.setBiometrics);
  const setAutoLockTimeout = useSecurityStore((s) => s.setAutoLockTimeout);
  const setGoogleRecoveryEnabled = useSecurityStore((s) => s.setGoogleRecoveryEnabled);
  const setAntiBruteForceLimit = useSecurityStore((s) => s.setAntiBruteForceLimit);
  const setExportEncryptedBackup = useSecurityStore((s) => s.setExportEncryptedBackup);

  // ── Setup Dialog State ──────────────────────────────────────────────────
  const [isSetupOpen, setIsSetupOpen] = useState(false);
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [selectedQuestion, setSelectedQuestion] = useState<string>(PRESET_SECURITY_QUESTIONS[0]);
  const [customQuestion, setCustomQuestion] = useState("");
  const [securityAnswer, setSecurityAnswer] = useState("");
  const [showAnswer, setShowAnswer] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  // ── Verification Dialog State (Re-auth with Current PIN) ─────────────────
  const [isVerifyOpen, setIsVerifyOpen] = useState(false);
  const [verifyPin, setVerifyPin] = useState("");
  const [verifyTargetAction, setVerifyTargetAction] = useState<"change" | "remove" | null>(null);
  const [verifyError, setVerifyError] = useState(false);

  // Handle opening the Setup Dialog
  const handleOpenSetup = () => {
    setNewPin("");
    setConfirmPin("");
    setSelectedQuestion(securityQuestion || PRESET_SECURITY_QUESTIONS[0]);
    setCustomQuestion("");
    setSecurityAnswer("");
    setShowAnswer(false);
    setSetupError(null);
    setIsSetupOpen(true);
  };

  // Open Current PIN verification before changing or removing
  const handleRequestAction = (action: "change" | "remove") => {
    setVerifyPin("");
    setVerifyError(false);
    setVerifyTargetAction(action);
    setIsVerifyOpen(true);
  };

  // Verify Current PIN
  const handleVerifyCurrentPin = async (inputPin: string) => {
    setVerifyPin(inputPin);
    if (inputPin.length !== 4) return;

    const hashed = await hashPin(inputPin);
    if (hashed === appLockPin) {
      setIsVerifyOpen(false);
      setVerifyPin("");
      setVerifyError(false);

      if (verifyTargetAction === "change") {
        handleOpenSetup();
      } else if (verifyTargetAction === "remove") {
        clearPinAndSecurity();
        budgetActions.setAppLockPin(null);
        toast.info(t("settings.pinRemoved", appLanguage));
      }
    } else {
      setVerifyError(true);
      toast.error(t("settings.currentPinIncorrect", appLanguage));
      setTimeout(() => {
        setVerifyPin("");
        setVerifyError(false);
      }, 1000);
    }
  };

  // Save new PIN and Security Question
  const handleSaveSecuritySetup = async () => {
    setSetupError(null);

    if (newPin.length !== 4) {
      setSetupError(t("settings.enterPin", appLanguage));
      return;
    }

    if (newPin !== confirmPin) {
      setSetupError(t("settings.pinMismatch", appLanguage));
      return;
    }

    const resolvedQuestion =
      selectedQuestion === "custom" ? customQuestion.trim() : selectedQuestion.trim();

    if (!resolvedQuestion) {
      setSetupError("Please choose or enter a valid security question.");
      return;
    }

    const trimmedAnswer = securityAnswer.trim();
    if (trimmedAnswer.length < 3) {
      setSetupError(t("settings.securityAnswerShort", appLanguage));
      return;
    }

    try {
      const salt = securitySalt || generateSalt();
      const hashedPin = await hashPin(newPin);
      const hashedAnswer = await hashSecurityAnswer(trimmedAnswer, salt);

      setSecurityCredentials(hashedPin, resolvedQuestion, hashedAnswer, salt);
      budgetActions.setAppLockPin(hashedPin);

      setIsSetupOpen(false);
      toast.success(t("settings.pinUpdated", appLanguage));
    } catch (e) {
      setSetupError("Failed to hash and save credentials.");
    }
  };

  const handleToggleBiometrics = (checked: boolean) => {
    setBiometrics(checked);
    budgetActions.setBiometrics(checked);
  };

  const effectiveQuestion = selectedQuestion === "custom" ? customQuestion : selectedQuestion;
  const isSetupValid =
    newPin.length === 4 &&
    confirmPin.length === 4 &&
    newPin === confirmPin &&
    effectiveQuestion.trim().length > 3 &&
    securityAnswer.trim().length >= 3;

  return (
    <div className="flex flex-col gap-6">
      {/* ── Core Master Security ──────────────────────────────────────── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {t("settings.tabSecurity", appLanguage)}
        </p>
        <div className="rounded-2xl border border-border/70 bg-card divide-y divide-border/60 overflow-hidden">
          {/* Master PIN Status & Setup */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-4 py-4">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Label className="text-sm font-semibold text-foreground">
                  {t("settings.tabSecurity", appLanguage)} PIN
                </Label>
                {appLockPin ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    <ShieldCheck className="h-3 w-3" />
                    {t("settings.securityConfigured", appLanguage)}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground border border-border">
                    <Lock className="h-3 w-3" />
                    Not Set
                  </span>
                )}
              </div>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t("settings.securityPinDesc", appLanguage)}
                </p>
              )}
              {appLockPin && securityQuestion && (
                <p className="text-[11px] text-muted-foreground/80 flex items-center gap-1.5 pt-0.5">
                  <HelpCircle className="h-3 w-3 text-primary shrink-0" />
                  <span className="truncate">Recovery Question: &ldquo;{securityQuestion}&rdquo;</span>
                </p>
              )}
              {appLockPin && !securityQuestion && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1.5 pt-0.5 font-medium">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  No recovery question configured. Tap Change to add one.
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1 sm:pt-0 shrink-0">
              {!appLockPin ? (
                <Button
                  size="sm"
                  onClick={handleOpenSetup}
                  className="rounded-xl text-xs h-9 px-4 font-medium shadow-sm"
                >
                  <KeyRound className="h-3.5 w-3.5 mr-1.5" />
                  {t("settings.pinSetupTitle", appLanguage)}
                </Button>
              ) : (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleRequestAction("change")}
                    className="rounded-xl text-xs h-9 font-medium"
                  >
                    {t("settings.changePin", appLanguage)}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRequestAction("remove")}
                    className="rounded-xl text-xs h-9 text-destructive hover:bg-destructive/10 hover:text-destructive font-medium"
                  >
                    {t("settings.removePin", appLanguage)}
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Biometrics */}
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">
                {t("settings.tabSecurity", appLanguage)} Biometrics
              </Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">
                  {t("settings.biometricsDesc", appLanguage)}
                </p>
              )}
            </div>
            <Switch checked={biometricsEnabled} onCheckedChange={handleToggleBiometrics} />
          </div>
        </div>
      </section>

      {/* ── Advanced Protection ──────────────────────────────────────── */}
      <section>
        <p className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {t("settings.advancedSecurity", appLanguage)}
        </p>
        <div className="rounded-2xl border border-border/70 bg-card divide-y divide-border/60 overflow-hidden">
          {/* Auto-Lock Inactivity */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">
                {t("settings.autoLock", appLanguage)}
              </Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">
                  {t("settings.autoLockDesc", appLanguage)}
                </p>
              )}
            </div>
            <Select
              value={autoLockTimeout}
              onValueChange={(val) => setAutoLockTimeout(val as AutoLockTimeout)}
            >
              <SelectTrigger className="w-full sm:w-[190px] h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="immediately" className="text-xs">
                  {t("settings.autoLockImmediately", appLanguage)}
                </SelectItem>
                <SelectItem value="1m" className="text-xs">
                  {t("settings.autoLock1m", appLanguage)}
                </SelectItem>
                <SelectItem value="5m" className="text-xs">
                  {t("settings.autoLock5m", appLanguage)}
                </SelectItem>
                <SelectItem value="15m" className="text-xs">
                  {t("settings.autoLock15m", appLanguage)}
                </SelectItem>
                <SelectItem value="30m" className="text-xs">
                  {t("settings.autoLock30m", appLanguage)}
                </SelectItem>
                <SelectItem value="never" className="text-xs">
                  {t("settings.autoLockNever", appLanguage)}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Google Drive Recovery */}
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">
                {t("settings.googleRecovery", appLanguage)}
              </Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">
                  {t("settings.googleRecoveryDesc", appLanguage)}
                </p>
              )}
            </div>
            <Switch
              checked={googleRecoveryEnabled}
              onCheckedChange={setGoogleRecoveryEnabled}
            />
          </div>

          {/* Anti-Brute-Force Lockout */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">
                {t("settings.antiBruteForce", appLanguage)}
              </Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">
                  {t("settings.antiBruteForceDesc", appLanguage)}
                </p>
              )}
            </div>
            <Select
              value={String(antiBruteForceLimit)}
              onValueChange={(val) => setAntiBruteForceLimit(Number(val) as AntiBruteForceLimit)}
            >
              <SelectTrigger className="w-full sm:w-[190px] h-9 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="3" className="text-xs">
                  {t("settings.antiBruteForce3", appLanguage)}
                </SelectItem>
                <SelectItem value="5" className="text-xs">
                  {t("settings.antiBruteForce5", appLanguage)}
                </SelectItem>
                <SelectItem value="10" className="text-xs">
                  {t("settings.antiBruteForce10", appLanguage)}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Encrypted Backup */}
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="space-y-0.5 min-w-0 flex-1">
              <Label className="text-sm font-normal text-foreground">
                {t("settings.encryptedBackup", appLanguage)}
              </Label>
              {!hideSettingsDescriptions && (
                <p className="text-xs text-muted-foreground">
                  {t("settings.encryptedBackupDesc", appLanguage)}
                </p>
              )}
            </div>
            <Switch
              checked={exportEncryptedBackup}
              onCheckedChange={setExportEncryptedBackup}
            />
          </div>
        </div>
      </section>

      {/* ── Setup PIN & Security Question Dialog ─────────────────────── */}
      <Dialog open={isSetupOpen} onOpenChange={setIsSetupOpen}>
        <DialogContent className="max-w-md rounded-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-primary" />
              {t("settings.pinSetupTitle", appLanguage)}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {t("settings.pinSetupDesc", appLanguage)}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4 py-2">
            {/* Step 1: New PIN */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">
                1. {t("settings.enterPin", appLanguage)}
              </Label>
              <div className="flex justify-center py-1">
                <InputOTP
                  maxLength={4}
                  value={newPin}
                  onChange={(v) => {
                    setNewPin(v);
                    setSetupError(null);
                  }}
                  autoFocus
                >
                  <InputOTPGroup className="gap-2">
                    <InputOTPSlot index={0} />
                    <InputOTPSlot index={1} />
                    <InputOTPSlot index={2} />
                    <InputOTPSlot index={3} />
                  </InputOTPGroup>
                </InputOTP>
              </div>
            </div>

            {/* Step 2: Confirm PIN */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">
                2. {t("settings.confirmPin", appLanguage)}
              </Label>
              <div className="flex justify-center py-1">
                <InputOTP
                  maxLength={4}
                  value={confirmPin}
                  onChange={(v) => {
                    setConfirmPin(v);
                    setSetupError(null);
                  }}
                >
                  <InputOTPGroup className="gap-2">
                    <InputOTPSlot index={0} />
                    <InputOTPSlot index={1} />
                    <InputOTPSlot index={2} />
                    <InputOTPSlot index={3} />
                  </InputOTPGroup>
                </InputOTP>
              </div>
              {confirmPin.length === 4 && newPin !== confirmPin && (
                <p className="text-[11px] text-destructive text-center font-medium">
                  {t("settings.pinMismatch", appLanguage)}
                </p>
              )}
              {confirmPin.length === 4 && newPin === confirmPin && (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 text-center font-medium flex items-center justify-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" /> PINs match
                </p>
              )}
            </div>

            {/* Step 3: Security Question */}
            <div className="space-y-1.5 pt-2 border-t border-border/60">
              <Label className="text-xs font-semibold text-foreground">
                3. {t("settings.securityQuestion", appLanguage)}
              </Label>
              <p className="text-[11px] text-muted-foreground">
                {t("settings.securityQuestionDesc", appLanguage)}
              </p>

              <Select
                value={selectedQuestion}
                onValueChange={(val) => {
                  setSelectedQuestion(val);
                  setSetupError(null);
                }}
              >
                <SelectTrigger className="w-full text-xs h-9 rounded-xl">
                  <SelectValue placeholder={t("settings.securityQuestionSelect", appLanguage)} />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  {PRESET_SECURITY_QUESTIONS.map((q) => (
                    <SelectItem key={q} value={q} className="text-xs">
                      {q}
                    </SelectItem>
                  ))}
                  <SelectItem value="custom" className="text-xs font-semibold text-primary">
                    + Write custom question...
                  </SelectItem>
                </SelectContent>
              </Select>

              {selectedQuestion === "custom" && (
                <Input
                  className="text-xs h-9 rounded-xl mt-2"
                  placeholder={t("settings.customQuestionPlaceholder", appLanguage)}
                  value={customQuestion}
                  onChange={(e) => {
                    setCustomQuestion(e.target.value);
                    setSetupError(null);
                  }}
                />
              )}
            </div>

            {/* Step 4: Security Answer */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">
                4. {t("settings.securityAnswer", appLanguage)}
              </Label>
              <div className="relative">
                <Input
                  type={showAnswer ? "text" : "password"}
                  className="text-xs h-9 rounded-xl pr-10"
                  placeholder={t("settings.securityAnswerPlaceholder", appLanguage)}
                  value={securityAnswer}
                  onChange={(e) => {
                    setSecurityAnswer(e.target.value);
                    setSetupError(null);
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute right-1 top-1 h-7 w-7 text-muted-foreground hover:text-foreground"
                  onClick={() => setShowAnswer(!showAnswer)}
                  aria-label={showAnswer ? "Hide Answer" : "Show Answer"}
                >
                  {showAnswer ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground">
                Answers are case-insensitive and encrypted with an offline cryptographic hash.
              </p>
            </div>

            {setupError && (
              <p className="text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-xl p-2.5 text-center font-medium">
                {setupError}
              </p>
            )}
          </div>

          <DialogFooter className="flex-col sm:flex-row gap-2 pt-2 border-t border-border/60">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsSetupOpen(false)}
              className="rounded-xl text-xs h-9"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSaveSecuritySetup}
              disabled={!isSetupValid}
              className="rounded-xl text-xs h-9 font-semibold"
            >
              Save Credentials
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Re-auth Verification Dialog (Enter Current PIN) ──────────── */}
      <Dialog open={isVerifyOpen} onOpenChange={setIsVerifyOpen}>
        <DialogContent className="max-w-xs rounded-2xl text-center">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-center">
              {t("settings.verifyToProceed", appLanguage)}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground text-center">
              {t("settings.currentPinRequired", appLanguage)}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col items-center py-4">
            <InputOTP
              maxLength={4}
              value={verifyPin}
              onChange={handleVerifyCurrentPin}
              autoFocus
            >
              <InputOTPGroup className="gap-2">
                <InputOTPSlot index={0} className={verifyError ? "border-destructive text-destructive" : ""} />
                <InputOTPSlot index={1} className={verifyError ? "border-destructive text-destructive" : ""} />
                <InputOTPSlot index={2} className={verifyError ? "border-destructive text-destructive" : ""} />
                <InputOTPSlot index={3} className={verifyError ? "border-destructive text-destructive" : ""} />
              </InputOTPGroup>
            </InputOTP>

            {verifyError && (
              <p className="text-xs text-destructive font-medium mt-3 animate-in fade-in">
                {t("settings.currentPinIncorrect", appLanguage)}
              </p>
            )}
          </div>

          <DialogFooter className="sm:justify-center">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsVerifyOpen(false)}
              className="rounded-xl text-xs h-9 w-full"
            >
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
});
