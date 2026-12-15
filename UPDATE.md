# Pacific Budget — Feature Changelog

> A complete log of every feature built in this app, from the ground up.

---

## 🚀 Version 1.1.8 Update (Current Release)

### 🛠️ Versioning & Platform Release
- **Version Bump**: Increment application release version to `1.1.8`.
- **Synced Android Metadata**: `versionName` updated to `1.1.8`, `versionCode` updated to `10108`.
- **Electron Distribution**: Compiled updated Windows desktop installation binary.

---

## 🚀 Version 1.1.7 Update

### 🌐 Internationalization (i18n) & Multi-Language
- **9 Supported Languages**: English, Spanish, French, German, Arabic, Hindi, Yoruba, Hausa, and Igbo
- **Dynamic RTL Support**: Full right-to-left layout adaptation for Arabic
- **Language Selector Component** (`LanguageSelector.tsx`): Easy switching from display settings

### 🎙️ AI Voice & Mobile Assistant Stability
- **Android Oscillation Fix**: Eliminated rapid connection flapping during voice input in `AIAssistantWidget.tsx`
- **Native Speech Recognition Optimization**: Improved microphone buffer and error recovery on Android

### 📱 Android & Mobile Experience
- **Scroll Restoration**: Smooth automatic scroll reset to top on route navigation
- **Mobile Touch Optimization**: Standardized touch target sizing (≥48px) and dialog layouts across Android viewports
- **Alphabetical Category Sorting**: Categories automatically sorted A-Z in Settings dialog

### 🛠️ Versioning & Android Build
- **Synced Android Metadata**: `versionName` updated to `1.1.7`, `versionCode` updated to `10107`
- **Android Build Automation**: Standalone Gradle release build script (`scripts/gradle-build.cjs`)

---

## 🏗️ Core Foundation

### App Architecture
- **Electron Desktop App** — runs as a native desktop application on Windows/Mac, with a web-based UI powered by **React + TanStack Start**
- **File-based routing** via TanStack Router (`index.tsx`, `transactions.tsx`, `bills.tsx`, etc.)
- **Zustand budget store** (`budget-store.ts`) — single source of truth for all financial data, persisted to `localStorage`
- **Dark/Light theme** toggle with system-aware default
- **PWA support** — can be installed as a Progressive Web App on mobile browsers
- **Onboarding modal** — guided setup wizard for new users (currency, income/expense budgets, categories, sources)
- **App Shell** (`AppShell.tsx`) — responsive sidebar navigation on desktop, bottom tab bar on mobile

---

## 📊 Dashboard (Home)

- **Summary stat cards** — Total Income, Total Expenses, Net Balance, Savings Rate
- **Budget progress bars** — visual income vs expense budget tracking
- **Cashflow chart** — bar chart showing income vs expenses over time
- **Category breakdown (Pie chart)** — interactive donut chart with legend
- **Advances overview** — tracked money paid on behalf of others
- **Source-level filtering** — filter all dashboard data by bank/account source
- **Month selector** — navigate between months to view historical data
- **Web Workers** — dashboard calculations offloaded to a background worker (`dashboard.worker.ts`) for non-blocking UI performance

---

## 💳 Transactions

### Transaction Types
- **Expense** — money spent
- **Income** — money received
- **Transfer** — between own accounts
- **Advance** — paid on someone else's behalf
- **Reimbursement** — money returned/recovered

### Add Transaction Form (`TransactionDialog.tsx`)
- Full form with: Type, Date, Description, Category, Amount, Source (Bank), Notes
- **VAT toggle** — automatically calculates VAT at configurable rate for income transactions
- **Destination Source** field for transfers between accounts
- **Scan Receipt** button — opens camera (on Android: native back camera; on desktop: file picker) and uses AI to auto-fill the form fields from a photo of a receipt
- AI-powered receipt parsing with loading overlay and success/error toasts

### Transactions Table (`TransactionsTable.tsx`)
- Sortable columns (date, name, amount, category)
- Inline edit and delete per row
- Color-coded transaction type badges
- Pagination for large datasets
- **Bulk Edit Dialog** — select multiple transactions and batch-edit category, source, or type

### Filtering (`TransactionFilters.tsx`)
- Filter by: Type, Category, Source, Date range, Search term
- Filter state persisted during session

---

## 📋 Dedicated Transaction Pages
- `/expenses` — expenses-only view with filters
- `/income` — income-only view with filters
- `/advances` — advances tracking with balance owed per person
- `/transfers` — transfers between sources

---

## 🗒️ Bills & Subscriptions (`/bills`)
- Add recurring bills with: name, amount, category, due date, frequency
- Bill status tracking (paid / unpaid / overdue)
- Mark bills as paid
- Sort and filter bills
- Bill summary — total monthly commitments

---

## 🧾 VAT Management (`/vat`)
- VAT rate configuration (per user settings)
- VAT collected vs VAT owed summary
- **VAT Reconciliation Dialog** — generate a reconciliation report for a date range
- Export VAT data

---

## 📥 Import & Export

### CSV / Excel Import (`ImportDialog.tsx`)
- Import transactions from `.csv` or `.xlsx` files
- **AI-powered column mapping** — AI detects which columns map to date, description, amount, etc.
- Preview table before confirming import
- Duplicate detection

### Bank Statement Import (`BankImportDialog.tsx`)
- Supports common Nigerian bank statement formats (PDF-style CSV)
- Background Web Worker (`bank-parser.worker.ts`) for non-blocking parsing of large files
- Intelligent date and amount parsing

### XLSX Sync (`xlsx-sync.ts`)
- Export all transactions to Excel
- Two-way sync capability

---

## ☁️ Cloud Sync (`CloudSyncPanel.tsx`)

### Google Drive Sync
- OAuth2 Google Sign-In inside Electron (custom redirect flow)
- Upload budget data to Google Drive as a JSON file
- Download / restore from Google Drive
- Sync status indicator and last-synced timestamp
- Conflict resolution on restore

### Supabase Integration
- Alternative cloud backend via Supabase
- Real-time sync support

---

## 🔒 App Security

### App Lock (`AppLock.tsx`)
- PIN code lock — set a 4-digit PIN to protect the app
- Auto-lock after configurable idle timeout
- Biometric lock option (where supported)
- Lock screen UI with PIN entry pad

---

## ⚙️ Settings (`SettingsDialog.tsx`)

### General
- **Currency selector** — supports 50+ world currencies with symbol display
- **Date format** — choose between dd/MM/yyyy, MM/dd/yyyy, yyyy-MM-dd
- **Monthly Income & Expense Budget** targets

### Categories
- Add, edit, delete custom expense categories
- Add, edit, delete custom income categories
- Separate category lists per transaction type

### Sources (Bank Accounts)
- Add and manage bank/wallet sources (GTBank, Access, Opay, Cash, etc.)
- Source color coding

### VAT
- Set VAT rate (%)
- Enable/disable VAT tracking

### AI Configuration
- Add multiple AI API keys (OpenAI, Anthropic/Claude, Google Gemini, Grok, Groq)
- Set a default key with ⭐ star marker
- Per-key model selection
- AI Receipt Scanning mode (On/Off)
- AI Predictive Insights toggle
- AI Assistant toggle

---

## 🤖 AI Features

### AI Assistant Widget (`AIAssistantWidget.tsx`)
- **Floating draggable button** — pinned to right edge of screen on both desktop and mobile, draggable up/down to any position (position saved to localStorage)
- **Desktop:** Slides in a full side-panel from the right edge
- **Mobile:** Opens as a full-screen chat overlay
- **Offline Mode** — rule-based smart answers computed locally from your data (no internet needed)
- **Online Mode** — sends questions to your real AI provider with your budget data as context

#### Chat Features
- Multi-turn conversation with message history
- Suggested quick questions
- "Clear conversation" button
- Context-aware: sends today's date, latest transaction date, and month-by-month category spending to the AI
- Markdown rendering — **bold text** rendered properly in responses

#### Voice Chat
- **🎙️ Microphone button** — tap to speak your question (Speech-to-Text via Web Speech API)
- Pulsing red indicator while listening
- **🔊 AI Voice toggle** — when enabled, AI responses are read aloud using Text-to-Speech
- Smart voice selection — automatically picks the best natural-sounding voice on your device (Google voices, Natural/Premium voices preferred over robotic defaults)

#### AI Controls Bar
- Offline / Online mode toggle
- API Key selector dropdown (shows provider colour dot + default star)
- Model selector dropdown (lists all models for selected provider)
- Compact, always-accessible bar between header and chat

#### Providers Supported
| Provider | Example Models |
|---|---|
| OpenAI | gpt-4o, gpt-4o-mini |
| Anthropic | claude-haiku-4-5, claude-sonnet-4 |
| Google Gemini | gemini-2.5-flash, gemini-2.5-pro |
| Grok (xAI) | grok-3 |
| Groq | llama-3.3-70b-versatile |

### AI Predictive Insights
- **Net Balance** — current income minus expenses
- **3-Month Forecast** — projected balance based on spending trends
- **Top Spending Category** — highest expense category
- **Recommended Savings/Month** — 20% savings target calculation

### AI Receipt Scanner (`ai-receipt.ts`)
- Send a photo of a receipt to AI
- AI extracts: merchant name, amount, date, category
- Auto-fills the Add Transaction form
- Works with any configured AI key

### AI CSV Import (`ai-import.ts`, `ai-parser.ts`)
- Detect and map CSV columns automatically
- Handle unusual bank statement formats

---

## 📱 Mobile Optimizations

- **Bottom navigation bar** — thumb-friendly tab navigation on mobile
- **Glow-free buttons** — clean flat button design across the entire app (no box-shadow glow)
- Full-screen sheet/dialog animations (slide up from bottom on mobile)
- Safe area insets support for notch/home-bar phones
- Touch drag support for the AI assistant floating button
- Receipt scanning opens back camera directly on Android (`capture="environment"`)

---

## 🎨 UI / UX Polish

- **Glassmorphism + dark mode** design system
- **Inter / system font** typography
- Smooth transitions and micro-animations
- Responsive layout — works on mobile (320px) up to widescreen desktop
- Custom CSS charts (`css-charts.tsx`) — bar and pie charts without heavy chart libraries
- Sonner toast notifications for all user actions
- Drag handles on bottom sheets for mobile dismissal
- Custom scrollbar hiding (`hide-scrollbar`) for clean overflow areas

---

## 🛠️ Developer / Infrastructure

- **TanStack Start** (React full-stack framework)
- **Electron** — desktop shell (`src/electron/`)
- **Zustand** — state management with localStorage persistence
- **React Hook Form** — form management in all dialogs
- **Radix UI** — accessible primitives (Dialog, Select, Switch, etc.)
- **Lucide React** — icon library
- **Sonner** — toast notifications
- **date-fns** — date formatting
- **Web Workers** — offloaded heavy computation (dashboard stats, bank parsing)
- **Vite** — build tooling and hot-reload dev server
- **TypeScript** — full type safety across the codebase

---

- **Version 1.1.4 Release Build** — Updated app version to 1.1.4, synchronized Android versionCode to 10104, and generated production Electron desktop installer and Android APK package.
- **Version 1.1.5 Release Build** — Updated app version to 1.1.5, fixed settings scroll issue, and generated production builds.

*Last updated: August 2026*
