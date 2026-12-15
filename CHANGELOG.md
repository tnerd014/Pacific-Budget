# Changelog

All notable changes to the Pacific Budget application will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.1.8] - 2026-08-15

### 🚀 Release Build & Updates
- **Version Increment**: Bumped application release version to `1.1.8`.
- **Android Version Sync**: Updated Android `versionName` to `1.1.8` and `versionCode` to `10108` via `sync-android-version.cjs`.
- **Cross-Platform Release**: Compiled production Android APK and Electron Windows installer binaries.

### 🛡️ Security Hardening
- **Pro Licensing Integrity**: Removed debug `temp_local_unlock` bypass from all verification paths; only signed ECDSA JWTs grant Pro access.
- **Desktop OAuth PKCE**: Converted Google Sign-In to standard PKCE flow, removing client secret transmission and bundle exposure.
- **Encrypted Token Vault**: Migrated Google Drive refresh tokens to OS-level hardware-backed credential storage (`safeStorage` DPAPI/Keychain).
- **Android WebView Hardening**: Base64-encoded intent share payloads before evaluateJavascript execution to prevent script injection.

---

## [1.1.7] - 2026-08-14

### 🌐 Added & Internationalization
- **Multi-Language Support (i18n)**: Comprehensive translation engine across key UI flows (`src/lib/i18n.ts`) supporting English (`en-US`), Spanish (`es-ES`), French (`fr-FR`), German (`de-DE`), Arabic (`ar-SA`), Hindi (`hi-IN`), Yoruba (`yo-NG`), Hausa (`ha-NG`), and Igbo (`ig-NG`).
- **Dynamic RTL Layout Support**: Automatic document direction toggle (`dir="rtl"`) for Arabic language selection.
- **Language Selector UI**: Added `LanguageSelector.tsx` dropdown in settings and navigation.

### 🐛 Fixed & Improved
- **Android AI Voice Stability**: Fixed rapid connect/disconnect socket oscillation issue on Android mobile devices within `AIAssistantWidget.tsx`.
- **Route Navigation Scroll Position**: Enforced automatic scroll-to-top on route changes (`AppShell.tsx`, `bills.tsx`, `ai-tutorial.tsx`).
- **Settings Category Organization**: Updated Category settings to sort categories alphabetically by default.
- **Mobile UI Consistency**: Adjusted touch targets, padding, and dialog components for mobile viewport compliance.

### 📱 Android & Build Tooling
- **Android Version Sync**: Updated Android `versionName` to `1.1.7` and `versionCode` to `10107` via `sync-android-version.cjs`.
- **Gradle Release Compilation**: Built production Android APK via Capacitor and Android Gradle build tool.

---

## [1.1.6] - 2026-08-08

### Added
- **Pro Licensing & Verification**: Added offline license key verification and cloud sync panel.
- **VAT Management & Reporting**: Added VAT reconciliation dialog, rate configuration, and summary metrics.
- **AI Receipt & Bank Statement Importer**: Web worker-based statement parsing (`bank-parser.worker.ts`).
