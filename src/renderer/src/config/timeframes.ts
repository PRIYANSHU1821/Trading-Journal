export type TimeframeConfig = {
  zones: string[];
  layout: "single-row" | "two-row";
  row1?: string[];
  row2?: string[];
  row1Label?: string;
  row2Label?: string;
  hint: string;
};

export const TIMEFRAME_CONFIGS: Record<string, TimeframeConfig> = {
  OPTIONS_IN: {
    zones: ["1min", "5min", "15min", "75min", "125min", "1Day"],
    layout: "single-row",
    hint: "1m & 5m for entry timing · 15m for setup · 75m & 125m for trend · 1D for bias"
  },
  STOCKS_IN: {
    zones: ["75min", "125min", "1Day", "1Week", "1Month", "3Month", "6Month", "1Year"],
    layout: "two-row",
    row1: ["75min", "125min", "1Day", "1Week"],
    row2: ["1Month", "3Month", "6Month", "1Year"],
    row1Label: "Short term",
    row2Label: "Long term",
    hint: "75m & 125m for entry · Daily & Weekly for trend · Monthly+ for macro"
  },
  FUTURES_IN: {
    zones: ["5min", "15min", "1Hour", "4Hour", "1Day"],
    layout: "single-row",
    hint: "5m & 15m for entry · 1H for setup · 4H & 1D for trend"
  },
  GLOBAL_STANDARD: {
    zones: ["5min", "15min", "1Hour", "4Hour", "1Day"],
    layout: "single-row",
    hint: "5m & 15m for entry · 1H for structure · 4H & 1D for trend"
  },
  CRYPTO_GLOBAL: {
    zones: ["5min", "15min", "1Hour", "4Hour", "1Day"],
    layout: "single-row",
    hint: "5m & 15m for entry · 1H for structure · 4H & 1D for trend"
  },
  FOREX_GLOBAL: {
    zones: ["5min", "15min", "1Hour", "4Hour", "1Day"],
    layout: "single-row",
    hint: "5m & 15m for entry · 1H for structure · 4H & 1D for trend"
  },
  GOLD_GLOBAL: {
    zones: ["5min", "15min", "1Hour", "4Hour", "1Day"],
    layout: "single-row",
    hint: "5m & 15m for entry · 1H for structure · 4H & 1D for trend"
  }
};

const MCX_SYMBOLS = ["GOLD", "GOLDM", "GOLDPETAL", "SILVER", "SILVERM", "CRUDEOIL", "NATURALGAS", "COPPER", "ALUMINIUM", "ZINC"];

export function getTimeframeConfigKey(accountType: string, symbol?: string): string {
  const type = accountType.trim().toUpperCase();
  const upperSymbol = (symbol ?? "").trim().toUpperCase();

  if (type === "OPTIONS") return "OPTIONS_IN";
  if (type === "STOCKS") return "STOCKS_IN";
  if (type === "FUTURES") return "FUTURES_IN";
  if (type === "CRYPTO") return "CRYPTO_GLOBAL";
  if (type === "FOREX") {
    if (upperSymbol === "XAUUSD" || upperSymbol === "XAGUSD" || upperSymbol === "USOIL") return "GOLD_GLOBAL";
    return "GLOBAL_STANDARD";
  }
  if (upperSymbol === "XAUUSD" || MCX_SYMBOLS.includes(upperSymbol)) return "GLOBAL_STANDARD";
  return "GLOBAL_STANDARD";
}
