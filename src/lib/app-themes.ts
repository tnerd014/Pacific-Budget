/**
 * Curated Fintech & Editorial Theme System (ported from Payroll Pro)
 * Cohesively themes the full application shell (background, cards, sidebar, borders,
 * primary accent, and native Android status bar) across Light and Dark modes.
 */
import { syncStatusBar } from "./status-bar";

export type AppThemeCategory = "default" | "fintech" | "editorial";

export interface AppThemeTokens {
  shellBg: string;
  cardBg: string;
  cardBorder: string;
  sidebarBg: string;
  sidebarFg: string;
  primary: string;
  primaryFg: string;
  mutedBg: string;
  mutedFg: string;
  fg: string;
  heroBg: string;
  heroAccent: string;
}

export interface AppThemeDefinition {
  id: string;
  name: string;
  tag: string;
  category: AppThemeCategory;
  lightStatusBar: string;
  darkStatusBar: string;
  swatches: [string, string, string];
  light: AppThemeTokens;
  dark: AppThemeTokens;
}

export const CURATED_APP_THEMES: AppThemeDefinition[] = [
  {
    id: "ocean",
    name: "Pacific Ocean (Default)",
    tag: "Teal · Crisp Neutral · Signature",
    category: "default",
    lightStatusBar: "#f3fafa",
    darkStatusBar: "#0e2420",
    swatches: ["#2d756b", "#b2d8d4", "#f3fafa"],
    light: {
      shellBg: "#f6fbfb",
      cardBg: "#ffffff",
      cardBorder: "#d8eae8",
      sidebarBg: "#eef7f6",
      sidebarFg: "#13302c",
      primary: "#2d756b",
      primaryFg: "#ffffff",
      mutedBg: "#e9f3f2",
      mutedFg: "#4d6d68",
      fg: "#112623",
      heroBg: "linear-gradient(145deg, #1d574f 0%, #2d756b 100%)",
      heroAccent: "#5fc9ba",
    },
    dark: {
      shellBg: "#0b1a18",
      cardBg: "#112623",
      cardBorder: "#1e3e39",
      sidebarBg: "#0e211e",
      sidebarFg: "#ecfdf5",
      primary: "#5fc9ba",
      primaryFg: "#071a17",
      mutedBg: "#17332f",
      mutedFg: "#8eb8b1",
      fg: "#f0fdfa",
      heroBg: "linear-gradient(145deg, #163a35 0%, #0e2420 100%)",
      heroAccent: "#5fc9ba",
    },
  },
  {
    id: "stripe-violet",
    name: "Stripe Blurple",
    tag: "Blurple · Slate · SaaS Clean",
    category: "fintech",
    lightStatusBar: "#ffffff",
    darkStatusBar: "#0a0b14",
    swatches: ["#635bff", "#0a2540", "#f6f9fc"],
    light: {
      shellBg: "#f6f9fc",
      cardBg: "#ffffff",
      cardBorder: "#e3e8ee",
      sidebarBg: "#ffffff",
      sidebarFg: "#0a2540",
      primary: "#635bff",
      primaryFg: "#ffffff",
      mutedBg: "#eef2f7",
      mutedFg: "#52627a",
      fg: "#0a2540",
      heroBg: "linear-gradient(145deg, #0a2540 0%, #1c3d5e 100%)",
      heroAccent: "#635bff",
    },
    dark: {
      shellBg: "#0a0b14",
      cardBg: "#131629",
      cardBorder: "#252a47",
      sidebarBg: "#0f1221",
      sidebarFg: "#f6f9fc",
      primary: "#7a73ff",
      primaryFg: "#ffffff",
      mutedBg: "#1a1f36",
      mutedFg: "#94a3c2",
      fg: "#f6f9fc",
      heroBg: "linear-gradient(145deg, #1a1d38 0%, #111428 100%)",
      heroAccent: "#7a73ff",
    },
  },
  {
    id: "wise-lime",
    name: "Wise Forest & Lime",
    tag: "Forest Green · Bright Lime · Crisp",
    category: "fintech",
    lightStatusBar: "#ffffff",
    darkStatusBar: "#0b1900",
    swatches: ["#163300", "#9fe870", "#f4f7f2"],
    light: {
      shellBg: "#f4f7f2",
      cardBg: "#ffffff",
      cardBorder: "#dde5d7",
      sidebarBg: "#163300",
      sidebarFg: "#f4f7f2",
      primary: "#163300",
      primaryFg: "#9fe870",
      mutedBg: "#e9f0e4",
      mutedFg: "#4b6140",
      fg: "#132903",
      heroBg: "linear-gradient(145deg, #163300 0%, #234d04 100%)",
      heroAccent: "#9fe870",
    },
    dark: {
      shellBg: "#091205",
      cardBg: "#12210b",
      cardBorder: "#243c17",
      sidebarBg: "#0f1d08",
      sidebarFg: "#f4f7f2",
      primary: "#9fe870",
      primaryFg: "#0f2103",
      mutedBg: "#1a2f10",
      mutedFg: "#9eb88f",
      fg: "#f4f7f2",
      heroBg: "linear-gradient(145deg, #163300 0%, #0f2103 100%)",
      heroAccent: "#9fe870",
    },
  },
  {
    id: "revolut-blue",
    name: "Revolut Ocean",
    tag: "Cobalt Blue · Ice Slate · Banking",
    category: "fintech",
    lightStatusBar: "#ffffff",
    darkStatusBar: "#060b14",
    swatches: ["#0075eb", "#f2f6fb", "#0b192c"],
    light: {
      shellBg: "#f2f6fb",
      cardBg: "#ffffff",
      cardBorder: "#dbe4f0",
      sidebarBg: "#ffffff",
      sidebarFg: "#0b192c",
      primary: "#0075eb",
      primaryFg: "#ffffff",
      mutedBg: "#e6eef8",
      mutedFg: "#4d617a",
      fg: "#0b192c",
      heroBg: "linear-gradient(145deg, #0075eb 0%, #0054b8 100%)",
      heroAccent: "#60b2ff",
    },
    dark: {
      shellBg: "#060b14",
      cardBg: "#0d1729",
      cardBorder: "#1b2c47",
      sidebarBg: "#0a1220",
      sidebarFg: "#f1f5f9",
      primary: "#4da3ff",
      primaryFg: "#051224",
      mutedBg: "#13223b",
      mutedFg: "#8fa8c8",
      fg: "#f1f5f9",
      heroBg: "linear-gradient(145deg, #0052a8 0%, #0a254d 100%)",
      heroAccent: "#4da3ff",
    },
  },
  {
    id: "emerald",
    name: "Emerald Ledger",
    tag: "Wealth Green · Mint · Balanced",
    category: "fintech",
    lightStatusBar: "#ffffff",
    darkStatusBar: "#071510",
    swatches: ["#059669", "#10b981", "#ecfdf5"],
    light: {
      shellBg: "#f3faf6",
      cardBg: "#ffffff",
      cardBorder: "#d1fae5",
      sidebarBg: "#ffffff",
      sidebarFg: "#064e3b",
      primary: "#059669",
      primaryFg: "#ffffff",
      mutedBg: "#e6f6ee",
      mutedFg: "#3d6b59",
      fg: "#063b2d",
      heroBg: "linear-gradient(145deg, #065f46 0%, #059669 100%)",
      heroAccent: "#34d399",
    },
    dark: {
      shellBg: "#071510",
      cardBg: "#0d231b",
      cardBorder: "#1b3d30",
      sidebarBg: "#0a1c15",
      sidebarFg: "#ecfdf5",
      primary: "#34d399",
      primaryFg: "#04261a",
      mutedBg: "#133126",
      mutedFg: "#82b8a3",
      fg: "#ecfdf5",
      heroBg: "linear-gradient(145deg, #064e3b 0%, #0a1f18 100%)",
      heroAccent: "#34d399",
    },
  },
  {
    id: "terminal-amber",
    name: "Terminal Amber",
    tag: "Bloomberg Gold · Charcoal · Pro",
    category: "fintech",
    lightStatusBar: "#fffcf0",
    darkStatusBar: "#120e04",
    swatches: ["#d97706", "#f59e0b", "#1c1917"],
    light: {
      shellBg: "#fcfaf2",
      cardBg: "#ffffff",
      cardBorder: "#ede4c7",
      sidebarBg: "#1c1917",
      sidebarFg: "#fafaf9",
      primary: "#b45309",
      primaryFg: "#ffffff",
      mutedBg: "#f3ecd8",
      mutedFg: "#6b5c42",
      fg: "#1c1917",
      heroBg: "linear-gradient(145deg, #292524 0%, #44403c 100%)",
      heroAccent: "#f59e0b",
    },
    dark: {
      shellBg: "#100d06",
      cardBg: "#1a150b",
      cardBorder: "#332914",
      sidebarBg: "#141008",
      sidebarFg: "#fef3c7",
      primary: "#f59e0b",
      primaryFg: "#1c1404",
      mutedBg: "#261f10",
      mutedFg: "#bfa97a",
      fg: "#fef9e7",
      heroBg: "linear-gradient(145deg, #2b210d 0%, #171206 100%)",
      heroAccent: "#fbbf24",
    },
  },
  {
    id: "obsidian",
    name: "Obsidian Executive",
    tag: "Pure Zinc · High Contrast · Minimal",
    category: "fintech",
    lightStatusBar: "#ffffff",
    darkStatusBar: "#09090b",
    swatches: ["#18181b", "#71717a", "#f4f4f5"],
    light: {
      shellBg: "#fafafa",
      cardBg: "#ffffff",
      cardBorder: "#e4e4e7",
      sidebarBg: "#ffffff",
      sidebarFg: "#18181b",
      primary: "#18181b",
      primaryFg: "#ffffff",
      mutedBg: "#f4f4f5",
      mutedFg: "#52525b",
      fg: "#09090b",
      heroBg: "linear-gradient(145deg, #18181b 0%, #27272a 100%)",
      heroAccent: "#a1a1aa",
    },
    dark: {
      shellBg: "#09090b",
      cardBg: "#121215",
      cardBorder: "#27272a",
      sidebarBg: "#0c0c0e",
      sidebarFg: "#fafafa",
      primary: "#fafafa",
      primaryFg: "#09090b",
      mutedBg: "#1c1c21",
      mutedFg: "#a1a1aa",
      fg: "#fafafa",
      heroBg: "linear-gradient(145deg, #1f1f24 0%, #111114 100%)",
      heroAccent: "#e4e4e7",
    },
  },
  {
    id: "navy",
    name: "Private Bank Navy",
    tag: "Deep Navy · Gold Accent · Classic",
    category: "fintech",
    lightStatusBar: "#ffffff",
    darkStatusBar: "#060b18",
    swatches: ["#0f172a", "#3b82f6", "#f8fafc"],
    light: {
      shellBg: "#f4f6fa",
      cardBg: "#ffffff",
      cardBorder: "#dce3ee",
      sidebarBg: "#0f172a",
      sidebarFg: "#f8fafc",
      primary: "#1e3a8a",
      primaryFg: "#ffffff",
      mutedBg: "#e8edf6",
      mutedFg: "#475569",
      fg: "#0f172a",
      heroBg: "linear-gradient(145deg, #0f172a 0%, #1e3a8a 100%)",
      heroAccent: "#60a5fa",
    },
    dark: {
      shellBg: "#060b18",
      cardBg: "#0f172a",
      cardBorder: "#1e293b",
      sidebarBg: "#091022",
      sidebarFg: "#f8fafc",
      primary: "#60a5fa",
      primaryFg: "#061124",
      mutedBg: "#16223d",
      mutedFg: "#94a3b8",
      fg: "#f8fafc",
      heroBg: "linear-gradient(145deg, #172554 0%, #0f172a 100%)",
      heroAccent: "#60a5fa",
    },
  },
  {
    id: "material-sage",
    name: "Material Sage",
    tag: "Botanical Sage · Calm · Tactile",
    category: "editorial",
    lightStatusBar: "#f4f7f4",
    darkStatusBar: "#0d1410",
    swatches: ["#4a6741", "#a3b899", "#f4f7f4"],
    light: {
      shellBg: "#f4f7f4",
      cardBg: "#ffffff",
      cardBorder: "#dce4db",
      sidebarBg: "#ecf2ec",
      sidebarFg: "#243421",
      primary: "#4a6741",
      primaryFg: "#ffffff",
      mutedBg: "#e6ede6",
      mutedFg: "#53664f",
      fg: "#1e2b1c",
      heroBg: "linear-gradient(145deg, #3c5435 0%, #58784e 100%)",
      heroAccent: "#b7cfa8",
    },
    dark: {
      shellBg: "#0d1410",
      cardBg: "#141f18",
      cardBorder: "#26382c",
      sidebarBg: "#101913",
      sidebarFg: "#eef4ee",
      primary: "#9cc48e",
      primaryFg: "#11210e",
      mutedBg: "#1c2b21",
      mutedFg: "#96ad94",
      fg: "#eef4ee",
      heroBg: "linear-gradient(145deg, #1f3124 0%, #121c15 100%)",
      heroAccent: "#9cc48e",
    },
  },
  {
    id: "sand-mocha",
    name: "Sand & Mocha",
    tag: "Warm Linen · Espresso · Editorial",
    category: "editorial",
    lightStatusBar: "#faf6f1",
    darkStatusBar: "#17120e",
    swatches: ["#7c5338", "#d6bfa9", "#faf6f1"],
    light: {
      shellBg: "#faf6f1",
      cardBg: "#ffffff",
      cardBorder: "#e8dfd5",
      sidebarBg: "#f3ece3",
      sidebarFg: "#3b271a",
      primary: "#7c5338",
      primaryFg: "#ffffff",
      mutedBg: "#efe7dc",
      mutedFg: "#735a47",
      fg: "#2e1e14",
      heroBg: "linear-gradient(145deg, #5c3b26 0%, #8a5c3f 100%)",
      heroAccent: "#e0c0a2",
    },
    dark: {
      shellBg: "#17120e",
      cardBg: "#211a14",
      cardBorder: "#382c22",
      sidebarBg: "#1c1611",
      sidebarFg: "#f8f1e9",
      primary: "#d4a373",
      primaryFg: "#24160a",
      mutedBg: "#2c221a",
      mutedFg: "#b59d88",
      fg: "#f8f1e9",
      heroBg: "linear-gradient(145deg, #33251b 0%, #1c1510 100%)",
      heroAccent: "#d4a373",
    },
  },
  {
    id: "oxblood-shell",
    name: "Oxblood & Shell",
    tag: "Burgundy · Rose Cream · Heritage",
    category: "editorial",
    lightStatusBar: "#fcf5f6",
    darkStatusBar: "#190c10",
    swatches: ["#881337", "#e11d48", "#fcf5f6"],
    light: {
      shellBg: "#fcf5f6",
      cardBg: "#ffffff",
      cardBorder: "#f0dce0",
      sidebarBg: "#4c0519",
      sidebarFg: "#fff1f2",
      primary: "#9f1239",
      primaryFg: "#ffffff",
      mutedBg: "#f7e6e9",
      mutedFg: "#784452",
      fg: "#2e0b14",
      heroBg: "linear-gradient(145deg, #881337 0%, #be123c 100%)",
      heroAccent: "#fda4af",
    },
    dark: {
      shellBg: "#190c10",
      cardBg: "#261218",
      cardBorder: "#45202b",
      sidebarBg: "#200e14",
      sidebarFg: "#fff1f2",
      primary: "#fb7185",
      primaryFg: "#2b0710",
      mutedBg: "#331720",
      mutedFg: "#c7919e",
      fg: "#fff1f2",
      heroBg: "linear-gradient(145deg, #4c0519 0%, #240c13 100%)",
      heroAccent: "#fb7185",
    },
  },
  {
    id: "espresso-celadon",
    name: "Espresso & Celadon",
    tag: "Deep Roast · Jade Mint · Boutique",
    category: "editorial",
    lightStatusBar: "#f5f7f5",
    darkStatusBar: "#12100e",
    swatches: ["#3c2a21", "#68b0ab", "#f5f7f5"],
    light: {
      shellBg: "#f5f7f5",
      cardBg: "#ffffff",
      cardBorder: "#dde3df",
      sidebarBg: "#2c221e",
      sidebarFg: "#f5f7f5",
      primary: "#2f7a73",
      primaryFg: "#ffffff",
      mutedBg: "#e9efeb",
      mutedFg: "#586660",
      fg: "#221c19",
      heroBg: "linear-gradient(145deg, #2c221e 0%, #443630 100%)",
      heroAccent: "#68b0ab",
    },
    dark: {
      shellBg: "#12100e",
      cardBg: "#1b1816",
      cardBorder: "#302b27",
      sidebarBg: "#171412",
      sidebarFg: "#f5f7f5",
      primary: "#7cc6bf",
      primaryFg: "#0f2422",
      mutedBg: "#24201d",
      mutedFg: "#a6a19c",
      fg: "#f5f7f5",
      heroBg: "linear-gradient(145deg, #2b2420 0%, #171412 100%)",
      heroAccent: "#7cc6bf",
    },
  },
];

// Map legacy Pacific Budget theme IDs to closest curated theme
const LEGACY_MAP: Record<string, string> = {
  crimson: "oxblood-shell",
  amber: "terminal-amber",
  violet: "stripe-violet",
  rose: "oxblood-shell",
  indigo: "navy",
  slate: "obsidian",
};

export function resolveAppTheme(themeId: string | undefined): AppThemeDefinition {
  const mapped = (themeId && LEGACY_MAP[themeId]) || themeId || "ocean";
  return CURATED_APP_THEMES.find((t) => t.id === mapped) || CURATED_APP_THEMES[0];
}

function isHexDark(hex: string): boolean {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance < 0.42;
}

export function applyAppTheme(themeId: string | undefined, isDark: boolean) {
  if (typeof document === "undefined") return;
  const def = resolveAppTheme(themeId);
  const tokens = isDark ? def.dark : def.light;
  const root = document.documentElement;
  const isDarkSidebar = isDark || isHexDark(tokens.sidebarBg);
  const sidebarPrimary = isDarkSidebar ? tokens.heroAccent : tokens.primary;
  const sidebarPrimaryFg = isHexDark(sidebarPrimary) ? "#ffffff" : "#0b120e";

  root.dataset.appTheme = def.id;
  root.removeAttribute("data-color-theme");
  root.style.setProperty("--background", tokens.shellBg);
  root.style.setProperty("--foreground", tokens.fg);
  root.style.setProperty("--card", tokens.cardBg);
  root.style.setProperty("--card-foreground", tokens.fg);
  root.style.setProperty("--popover", tokens.cardBg);
  root.style.setProperty("--popover-foreground", tokens.fg);
  root.style.setProperty("--primary", tokens.primary);
  root.style.setProperty("--primary-foreground", tokens.primaryFg);
  root.style.setProperty("--ring", tokens.primary);
  root.style.setProperty("--muted", tokens.mutedBg);
  root.style.setProperty("--muted-foreground", tokens.mutedFg);
  root.style.setProperty("--secondary", tokens.mutedBg);
  root.style.setProperty("--secondary-foreground", tokens.fg);
  root.style.setProperty("--accent", tokens.mutedBg);
  root.style.setProperty("--accent-foreground", tokens.fg);
  root.style.setProperty("--border", tokens.cardBorder);
  root.style.setProperty("--input", tokens.cardBorder);
  root.style.setProperty("--sidebar", tokens.sidebarBg);
  root.style.setProperty("--sidebar-foreground", tokens.sidebarFg);
  root.style.setProperty("--sidebar-primary", sidebarPrimary);
  root.style.setProperty("--sidebar-primary-foreground", sidebarPrimaryFg);
  root.style.setProperty("--sidebar-ring", sidebarPrimary);
  root.style.setProperty(
    "--sidebar-border",
    isDarkSidebar ? "rgba(255,255,255,0.14)" : tokens.cardBorder
  );
  root.style.setProperty(
    "--sidebar-accent",
    isDarkSidebar ? "rgba(255,255,255,0.11)" : "rgba(0,0,0,0.06)"
  );
  root.style.setProperty("--sidebar-accent-foreground", tokens.sidebarFg);

  try {
    localStorage.setItem("pb_theme_dark", isDark ? "1" : "0");
    localStorage.setItem("pb_color_theme", def.id);
  } catch {
    // ignore storage errors
  }

  void syncStatusBar(isDark, isDark ? def.darkStatusBar : def.lightStatusBar);
}
