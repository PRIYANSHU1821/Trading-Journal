export type IndiaAccountType = "stocks" | "options" | "futures" | "crypto" | "forex";

export interface IndiaAccountProfile {
  id: IndiaAccountType;
  name: string;
  icon: string;
  color: string;
  description: string;
  brokerDefault: string;
  currency: "INR" | "USDT";
  initialBalance: number;
}

export interface ParsedTradeMeta {
  accountType: IndiaAccountType | "unknown";
  segment: string | null;
  exchange: string | null;
  strategy: string | null;
  optionType: "CE" | "PE" | null;
  optionTradeType: "Buy" | "Sell" | null;
  expiryType: "Weekly" | "Monthly" | null;
  leverage: number | null;
  pips: number | null;
  lotSize: number | null;
  lots: number | null;
  premiumBought: number | null;
  premiumSold: number | null;
}

export const INDIA_ACCOUNT_PROFILES: IndiaAccountProfile[] = [
  {
    id: "stocks",
    name: "NSE/BSE Stocks",
    icon: "ti-trending-up",
    color: "#185FA5",
    description: "Equity delivery & intraday - NSE & BSE",
    brokerDefault: "Zerodha",
    currency: "INR",
    initialBalance: 500000
  },
  {
    id: "options",
    name: "Index & Stock Options",
    icon: "ti-adjustments",
    color: "#534AB7",
    description: "NIFTY, BANKNIFTY, FINNIFTY, MIDCPNIFTY & stock options",
    brokerDefault: "Groww",
    currency: "INR",
    initialBalance: 300000
  },
  {
    id: "futures",
    name: "Futures",
    icon: "ti-chart-candle",
    color: "#993C1D",
    description: "Index futures, stock futures, commodity futures",
    brokerDefault: "Angel One",
    currency: "INR",
    initialBalance: 400000
  },
  {
    id: "crypto",
    name: "Bitcoin / Crypto",
    icon: "ti-currency-bitcoin",
    color: "#854F0B",
    description: "Bitcoin & major crypto - spot & futures",
    brokerDefault: "Binance",
    currency: "USDT",
    initialBalance: 5000
  },
  {
    id: "forex",
    name: "Forex",
    icon: "ti-world",
    color: "#0F6E56",
    description: "Currency pairs - occasional trades",
    brokerDefault: "ICICI Direct",
    currency: "INR",
    initialBalance: 200000
  }
];

export const BROKER_PRESETS = [
  { name: "Zerodha", model: "Rs 20/order flat, STT on sell side" },
  { name: "Groww", model: "Rs 20/order flat" },
  { name: "Angel One", model: "Rs 20/order flat" },
  { name: "Upstox", model: "Rs 20/order flat" },
  { name: "ICICI Direct", model: "0.55% (percentage based)" }
] as const;

export const INDIA_MARKET_HOURS = {
  nse: "NSE opens 9:15 AM, closes 3:30 PM IST",
  mcx: "MCX: 9:00 AM - 11:30 PM IST",
  crypto: "Crypto: 24x7"
} as const;

export const NSE_BSE_STOCKS = [
  "RELIANCE",
  "TCS",
  "HDFCBANK",
  "INFY",
  "ICICIBANK",
  "HINDUNILVR",
  "SBIN",
  "BAJFINANCE",
  "BHARTIARTL",
  "KOTAKBANK",
  "LT",
  "AXISBANK",
  "ASIANPAINT",
  "MARUTI",
  "TITAN",
  "SUNPHARMA",
  "WIPRO",
  "ONGC",
  "POWERGRID",
  "NTPC",
  "COALINDIA",
  "JSWSTEEL",
  "TATASTEEL",
  "HCLTECH",
  "TECHM",
  "NESTLEIND",
  "ULTRACEMCO",
  "GRASIM",
  "DIVISLAB",
  "DRREDDY",
  "CIPLA",
  "APOLLOHOSP",
  "ADANIENT",
  "ADANIPORTS",
  "ADANIGREEN",
  "BAJAJFINSV",
  "BAJAJ-AUTO",
  "HEROMOTOCO",
  "EICHERMOT",
  "M&M",
  "TATAMOTORS",
  "TATACONSUM",
  "BRITANNIA",
  "ITC",
  "PIDILITIND",
  "HAVELLS",
  "DMART",
  "NYKAA",
  "ZOMATO",
  "PAYTM",
  "POLICYBZR"
] as const;

export const OPTION_UNDERLYINGS = [
  { symbol: "NIFTY 50", lotSize: 65, kind: "index" },
  { symbol: "SENSEX", lotSize: 20, kind: "index" },
  { symbol: "BANKNIFTY", lotSize: 30, kind: "index" }
] as const;

export const FUTURES_UNDERLYINGS = [
  { symbol: "NIFTY", lotSize: 50, segment: "NSE F&O" },
  { symbol: "BANKNIFTY", lotSize: 15, segment: "NSE F&O" },
  { symbol: "FINNIFTY", lotSize: 40, segment: "NSE F&O" },
  ...NSE_BSE_STOCKS.slice(0, 50).map((symbol) => ({ symbol, lotSize: 250, segment: "NSE F&O" as const })),
  { symbol: "SILVER", lotSize: 30, segment: "MCX" },
  { symbol: "CRUDEOIL", lotSize: 100, segment: "MCX" },
  { symbol: "NATURALGAS", lotSize: 1250, segment: "MCX" },
  { symbol: "COPPER", lotSize: 2500, segment: "MCX" },
  { symbol: "ALUMINIUM", lotSize: 5000, segment: "MCX" },
  { symbol: "ZINC", lotSize: 5000, segment: "MCX" }
] as const;

export const CRYPTO_SYMBOLS = ["BTC/USDT", "ETH/USDT", "BNB/USDT"] as const;
export const CRYPTO_EXCHANGES = ["Binance", "WazirX", "CoinDCX", "Bybit"] as const;

export const FOREX_PAIRS = [
  { pair: "EUR/USD", segment: "International", lotSize: 100000 },
  { pair: "GBP/USD", segment: "International", lotSize: 100000 },
  { pair: "USD/JPY", segment: "International", lotSize: 100000 },
  { pair: "AUD/USD", segment: "International", lotSize: 100000 },
  { pair: "USD/CAD", segment: "International", lotSize: 100000 },
  { pair: "XAUUSD", segment: "International", lotSize: 100 },
  { pair: "XAGUSD", segment: "International", lotSize: 5000 },
  { pair: "USOIL", segment: "International", lotSize: 1000 }
] as const;

export const USDINR_REFERENCE_RATE = 83.5;

export function normalizeStockSymbol(raw: string): string {
  return raw.trim().toUpperCase();
}

export function getStockExchange(symbol: string): "NSE" | "BSE" {
  const normalized = normalizeStockSymbol(symbol);
  if (/^\d{4,6}$/.test(normalized)) return "BSE";
  return "NSE";
}

export function inferIndiaAccountType(assetType: string, notes: string | null): IndiaAccountType | "unknown" {
  const fromNotes = parseTaggedValue(notes, "Account Type");
  if (fromNotes) {
    const normalized = fromNotes.trim().toLowerCase();
    if (normalized === "stocks" || normalized === "options" || normalized === "futures" || normalized === "crypto" || normalized === "forex") {
      return normalized;
    }
  }

  const normalizedAsset = assetType.trim().toLowerCase();
  if (normalizedAsset === "stock") return "stocks";
  if (normalizedAsset === "option") return "options";
  if (normalizedAsset === "futures") return "futures";
  if (normalizedAsset === "crypto") return "crypto";
  if (normalizedAsset === "forex") return "forex";
  return "unknown";
}

export function parseTaggedValue(notes: string | null, key: string): string | null {
  if (!notes) return null;
  const match = notes.match(new RegExp(`(?:^|\\n)${key}:\\s*([^\\n]+)`, "i"));
  return match?.[1]?.trim() ?? null;
}

export function parseNumberTag(notes: string | null, key: string): number | null {
  const value = parseTaggedValue(notes, key);
  if (!value) return null;
  const parsed = Number(value.replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseTradeMeta(assetType: string, notes: string | null): ParsedTradeMeta {
  const accountType = inferIndiaAccountType(assetType, notes);
  const optionType = parseTaggedValue(notes, "Option Type");
  const optionTradeType = parseTaggedValue(notes, "Trade Type");
  const expiryType = parseTaggedValue(notes, "Expiry Type");

  return {
    accountType,
    segment: parseTaggedValue(notes, "Segment"),
    exchange: parseTaggedValue(notes, "Exchange"),
    strategy: parseTaggedValue(notes, "Strategy"),
    optionType: optionType === "CE" || optionType === "PE" ? optionType : null,
    optionTradeType: optionTradeType === "Buy" || optionTradeType === "Sell" ? optionTradeType : null,
    expiryType: expiryType === "Weekly" || expiryType === "Monthly" ? expiryType : null,
    leverage: parseNumberTag(notes, "Leverage"),
    pips: parseNumberTag(notes, "Pips"),
    lotSize: parseNumberTag(notes, "Lot Size"),
    lots: parseNumberTag(notes, "Lots"),
    premiumBought: parseNumberTag(notes, "Entry Premium"),
    premiumSold: parseNumberTag(notes, "Exit Premium")
  };
}

export function accountProfileByType(type: IndiaAccountType | "unknown"): IndiaAccountProfile | null {
  if (type === "unknown") return null;
  return INDIA_ACCOUNT_PROFILES.find((profile) => profile.id === type) ?? null;
}
