export type ThemeMode = "light" | "dark" | "system";
export type AssetTypeSetting = "stock" | "option" | "forex" | "crypto" | "futures";

export interface AppSettings {
  theme: ThemeMode;
  currency: string;
  defaultAccountId: number | null;
  defaultAssetType: AssetTypeSetting;
  preferredDataFolder: string | null;
  dateFormat: "DD/MM/YYYY";
  timeFormat: "24h";
  timezone: "Asia/Kolkata";
  brokerPreset: string;
  usdInrRate: number;
  goldMarketDefault: "MCX_INR" | "GLOBAL_XAUUSD";
}

const STORAGE_KEY = "tradelog:settings";

const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  currency: "INR",
  defaultAccountId: null,
  defaultAssetType: "stock",
  preferredDataFolder: null,
  dateFormat: "DD/MM/YYYY",
  timeFormat: "24h",
  timezone: "Asia/Kolkata",
  brokerPreset: "Zerodha",
  usdInrRate: 83.5,
  goldMarketDefault: "GLOBAL_XAUUSD"
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(next: AppSettings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

export function applyTheme(mode: ThemeMode): void {
  const root = document.documentElement;
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const shouldUseDark = mode === "dark" || (mode === "system" && prefersDark);
  root.classList.toggle("dark", shouldUseDark);
}
