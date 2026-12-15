# Monetization Strategy: The "Backpack" Method

## Overview
Pacific Budget uses a **Privacy-First, Local-First, One-Time Purchase** monetization strategy. 
The core application remains free for 1 workspace. Unlocking **unlimited workspaces and cross-platform syncing** is a paid "Pro" feature (**$24.99 Lifetime Purchase**, pay once, own forever across Desktop + Mobile).

Because the app is offline-first and we explicitly **do not want a centralized user database** (no email/password accounts), we manage Pro licenses cryptographically via the existing Google Drive sync payload.

## How It Works
1. **The Purchase (Android/iOS)**: The user taps "Upgrade to Pro" on their phone and buys the Lifetime Pro tier via Google Play (or Apple App Store).
2. **The Verification (Serverless)**: The mobile app silently sends the Store Receipt to a tiny, stateless Serverless Function (e.g., hosted on Vercel or Supabase). This function verifies the receipt with Google/Apple. If valid, it generates a JWT (JSON Web Token) cryptographically signed with a secret private key.
3. **The "Backpack" (Excel Sync)**: The mobile app receives this JWT (the License Key) and stores it locally. When the user enables Google Drive Sync, the app injects this License Key into a hidden sheet (_SysSettings) inside their .xlsx budget file.
4. **The Desktop Unlock**: The user opens the Electron Desktop app and clicks "Restore from Cloud". The Desktop app downloads the .xlsx file, finds the License Key, verifies the mathematical signature offline using a hardcoded Public Key, and permanently unlocks the Pro features.

## Why This Architecture?
* **Zero User Accounts**: Complete privacy. We do not store emails or passwords.
* **Seamless Cross-Platform**: By piggybacking on the existing Google Drive .xlsx sync, the Pro License automatically travels with the user's data. If they share their budget file, they share their Pro license—tying the license directly to their personal Google Drive.
* **No Server Maintenance**: The serverless function only runs when a purchase happens. There is no database to maintain or secure.

## Dealing with iOS (Apple's App Store)
If/when releasing an iPhone version, this architecture remains exactly the same, but with two minor additions to comply with Apple's strict rules:
1. We must integrate Apple's In-App Purchases (StoreKit) alongside Google Play Billing.
2. The tiny Serverless Function must be updated to verify both Apple receipts and Google receipts to issue the same JWT License Key.

## Implementation Roadmap
- [x] **Phase 1: Paywall UI**: Add isPro state. Block 2nd workspace creation for free users and display PaywallModal.tsx.
- [x] **Phase 2: Mobile Billing**: Integrate Capacitor billing plugin (@revenuecat/purchases-capacitor or similar) to trigger native purchase sheets.
- [ ] **Phase 3: Serverless Validator**: Build and deploy the receipt-verifying cloud function that issues the signed JWT.
- [ ] **Phase 4: Payload Injection**: Update xlsx-sync.ts to embed and extract the JWT from the .xlsx file.
- [ ] **Phase 5: Desktop Verification**: Add a lightweight crypto library to the Electron app to verify the JWT signature offline.