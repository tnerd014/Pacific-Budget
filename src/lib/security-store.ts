import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AutoLockTimeout = "immediately" | "1m" | "5m" | "15m" | "30m" | "never";
export type AntiBruteForceLimit = 3 | 5 | 10;

export interface SecurityState {
  appLockPin: string | null;
  securityQuestion: string | null;
  securityAnswerHash: string | null;
  securitySalt: string | null;
  biometricsEnabled: boolean;
  autoLockTimeout: AutoLockTimeout;
  googleRecoveryEnabled: boolean;
  antiBruteForceLimit: AntiBruteForceLimit;
  exportEncryptedBackup: boolean;
  failedAttempts: number;
  lockoutUntil: number | null;

  setAppLockPin: (pin: string | null) => void;
  setSecurityCredentials: (
    pin: string | null,
    question: string | null,
    answerHash: string | null,
    salt: string | null
  ) => void;
  setSecurityQuestionAndAnswer: (
    question: string | null,
    answerHash: string | null,
    salt: string | null
  ) => void;
  setBiometrics: (enabled: boolean) => void;
  setAutoLockTimeout: (timeout: AutoLockTimeout) => void;
  setGoogleRecoveryEnabled: (enabled: boolean) => void;
  setAntiBruteForceLimit: (limit: AntiBruteForceLimit) => void;
  setExportEncryptedBackup: (enabled: boolean) => void;
  recordFailedAttempt: () => { locked: boolean; lockoutUntil: number | null };
  clearLockout: () => void;
  clearPinAndSecurity: () => void;
  resetSecurity: () => void;
}

const DEFAULT_SECURITY_STATE: Omit<
  SecurityState,
  | "setAppLockPin"
  | "setSecurityCredentials"
  | "setSecurityQuestionAndAnswer"
  | "setBiometrics"
  | "setAutoLockTimeout"
  | "setGoogleRecoveryEnabled"
  | "setAntiBruteForceLimit"
  | "setExportEncryptedBackup"
  | "recordFailedAttempt"
  | "clearLockout"
  | "clearPinAndSecurity"
  | "resetSecurity"
> = {
  appLockPin: null,
  securityQuestion: null,
  securityAnswerHash: null,
  securitySalt: null,
  biometricsEnabled: false,
  autoLockTimeout: "5m",
  googleRecoveryEnabled: true,
  antiBruteForceLimit: 3,
  exportEncryptedBackup: false,
  failedAttempts: 0,
  lockoutUntil: null,
};

export const useSecurityStore = create<SecurityState>()(
  persist(
    (set, get) => ({
      ...DEFAULT_SECURITY_STATE,

      setAppLockPin: (pin: string | null) => set({ appLockPin: pin }),

      setSecurityCredentials: (pin, question, answerHash, salt) =>
        set({
          appLockPin: pin,
          securityQuestion: question,
          securityAnswerHash: answerHash,
          securitySalt: salt,
          failedAttempts: 0,
          lockoutUntil: null,
        }),

      setSecurityQuestionAndAnswer: (question, answerHash, salt) =>
        set({
          securityQuestion: question,
          securityAnswerHash: answerHash,
          securitySalt: salt,
        }),

      setBiometrics: (enabled: boolean) => set({ biometricsEnabled: enabled }),
      setAutoLockTimeout: (timeout: AutoLockTimeout) => set({ autoLockTimeout: timeout }),
      setGoogleRecoveryEnabled: (enabled: boolean) => set({ googleRecoveryEnabled: enabled }),
      setAntiBruteForceLimit: (limit: AntiBruteForceLimit) => set({ antiBruteForceLimit: limit }),
      setExportEncryptedBackup: (enabled: boolean) => set({ exportEncryptedBackup: enabled }),

      recordFailedAttempt: () => {
        const state = get();
        const nextAttempts = state.failedAttempts + 1;
        const limit = state.antiBruteForceLimit || 3;
        if (nextAttempts >= limit) {
          // Exponential / graduated backoff: 60s for first tier, increasing up to 15m
          const lockoutSeconds = Math.min(60 * Math.pow(2, nextAttempts - limit), 900);
          const until = Date.now() + lockoutSeconds * 1000;
          set({ failedAttempts: nextAttempts, lockoutUntil: until });
          return { locked: true, lockoutUntil: until };
        }
        set({ failedAttempts: nextAttempts });
        return { locked: false, lockoutUntil: null };
      },

      clearLockout: () => set({ failedAttempts: 0, lockoutUntil: null }),

      clearPinAndSecurity: () =>
        set({
          appLockPin: null,
          securityQuestion: null,
          securityAnswerHash: null,
          securitySalt: null,
          failedAttempts: 0,
          lockoutUntil: null,
        }),

      resetSecurity: () => set(DEFAULT_SECURITY_STATE),
    }),
    {
      name: "pacific-security",
      onRehydrateStorage: () => (state) => {
        // If no master PIN exists in security-store, attempt legacy migration from active budget store
        if (state && !state.appLockPin && typeof window !== "undefined") {
          try {
            const rawV1 = localStorage.getItem("pacific-budget-v1");
            if (rawV1) {
              const parsed = JSON.parse(rawV1);
              if (parsed.appLockPin) {
                state.setAppLockPin(parsed.appLockPin);
              }
              if (parsed.biometricsEnabled !== undefined) {
                state.setBiometrics(!!parsed.biometricsEnabled);
              }
            }
          } catch {
            // Ignore legacy parse errors
          }
        }
      },
    }
  )
);
