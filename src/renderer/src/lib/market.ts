import { parseTaggedValue } from "@/lib/indiaProfile";

export type MarketType = "IN" | "GLOBAL";
export type ForexSegment = "NSE_CURRENCY" | "INTERNATIONAL";
export type AccountType = "stocks" | "options" | "futures" | "crypto" | "forex" | "unknown";

const MCX_SYMBOLS = ["GOLD", "GOLDM", "GOLDPETAL", "SILVER", "SILVERM", "CRUDEOIL", "NATURALGAS", "COPPER", "ALUMINIUM", "ZINC"];

export function normalizeAccountType(input: string): AccountType {
  const value = input.trim().toLowerCase();
  if (value === "stocks" || value === "options" || value === "futures" || value === "crypto" || value === "forex") {
    return value;
  }
  return "unknown";
}

export function inferForexSegmentFromSymbol(symbol?: string): ForexSegment {
  const upper = (symbol ?? "").toUpperCase();
  if (upper.includes("/INR") || upper.endsWith("INR")) return "NSE_CURRENCY";
  return "INTERNATIONAL";
}

export function inferMarketType(accountType: AccountType, symbol?: string, forexSegment?: ForexSegment): MarketType {
  void symbol;
  void forexSegment;

  if (accountType === "stocks" || accountType === "options" || accountType === "futures") return "IN";
  if (accountType === "crypto") return "GLOBAL";
  if (accountType === "forex") return "GLOBAL";

  return "GLOBAL";
}

export function marketBadgeLabel(marketType: MarketType): string {
  return marketType === "IN" ? "₹ IN" : "$ USD";
}

export function marketTypeFromNotes(notes: string | null, fallbackAccountType: AccountType, symbol?: string, forexSegment?: ForexSegment): MarketType {
  void notes;
  return inferMarketType(fallbackAccountType, symbol, forexSegment);
}
