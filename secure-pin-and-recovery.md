# Plan: Secure PIN Setup & Hardened Security Question Recovery

## 1. Overview
Pacific Budget's current App Lock implementation contains a critical vulnerability where any user can bypass the PIN lock by clicking "Forgot PIN?" -> "Remove PIN & Unlock". Furthermore, PIN creation has no confirmation step, anti-brute-force lockout state is volatile (resets on page refresh), and anyone inside the app can clear the PIN without authentication.

This plan details the implementation of **Option A**:
1. Hardened Security Question & Answer setup and recovery.
2. Removal of the unauthenticated auth-bypass button.
3. 2-step PIN creation (Enter PIN + Confirm PIN).
4. Current PIN re-authentication required before changing or removing PIN.
5. Persistent rate limiting and brute-force lockout across page reloads.
6. Safe destructive reset ("Wipe Data & Reset") as an ultimate last resort for forgotten credentials.

---

## 2. Architecture & Design

### 2.1 State Management (`security-store.ts`)
Add the following fields to `SecurityState`:
- `securityQuestion: string | null`
- `securityAnswerHash: string | null`
- `securitySalt: string | null`
- `failedAttempts: number`
- `lockoutUntil: number | null`

Actions:
- `setSecurityCredentials(pinHash: string, question: string, answerHash: string, salt: string)`
- `clearPinAndSecurity()`
- `recordFailedAttempt(limit: number)`
- `resetLockout()`

### 2.2 Cryptographic Utilities (`security-crypto.ts`)
- `generateSalt()`: Generate secure cryptographically random hex salt.
- `hashPin(pin: string, salt?: string)`: Secure hash with backward compatibility for legacy salt.
- `hashSecurityAnswer(answer: string, salt: string)`:
  - Normalization: `.trim().toLowerCase()`
  - SHA-256 hash using random per-installation salt.
- `verifySecurityAnswer(answer: string, salt: string, expectedHash: string)`

### 2.3 Settings Configuration (`SecurityPanel.tsx`)
- **New PIN Setup Flow:**
  - Dialog or inline wizard:
    1. Enter new 4-digit PIN.
    2. Confirm 4-digit PIN.
    3. Choose Security Question (from curated privacy-friendly list or "Write custom question...").
    4. Enter Security Answer (minimum 3 characters, normalized).
    5. Save credentials.
- **Change / Remove PIN Flow:**
  - Prompt for Current PIN before enabling edits or clearing the lock.

### 2.4 Lock Screen & Recovery (`AppLock.tsx`)
- Remove `<AlertDialogAction id="confirm-remove-pin-btn">Remove PIN & Unlock</AlertDialogAction>` unauthenticated bypass.
- When "Forgot PIN?" is tapped:
  - Display "Answer Security Question" modal with the saved question.
  - If answer is correct: resets PIN and unlocks app.
  - If incorrect: increments persistent failed attempts, triggers lockout countdown.
  - Include Google OAuth / Biometric options if configured.
  - Include "Wipe App Data & Reset" fallback requiring explicit confirmation.

### 2.5 Multi-language Support (`i18n.ts`)
Add translation keys for:
- Security question labels and options
- Confirm PIN, Current PIN prompts
- Security answer input and errors
- Factory wipe warnings

---

## 3. Implementation Steps
1. **Cryptographic Utilities**: Add salt generator and answer hashing in `src/lib/security-crypto.ts`.
2. **Security Store**: Update `src/lib/security-store.ts` with question/answer state and persistent lockout.
3. **i18n Keys**: Add translation keys to `src/lib/i18n.ts`.
4. **SecurityPanel Component**: Rebuild PIN setup with 2-step PIN entry, current PIN verification, and security question selector.
5. **AppLock Component**: Wire up security question recovery dialog, persistent lockout, remove bypass button, and add destructive data wipe.
6. **Data Leakage Fix**: Remove plain PIN hash export from `src/lib/xlsx-sync.ts`.
7. **Verification**: Test PIN creation, confirmation, lockout persistence, question recovery, and app unlock.
