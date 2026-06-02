import type { Trade } from "@shared/trade";
import { inferIndiaAccountType, parseTaggedValue } from "@/lib/indiaProfile";
import { inferForexSegmentFromSymbol, inferMarketType } from "@/lib/market";

export type MarketScope = "INDIAN" | "FOREX";

const STORAGE_KEY = "tradelog:market-scope:v1";

export function loadMarketScope(): MarketScope | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === "INDIAN" || raw === "FOREX") return raw;
  return null;
}

export function saveMarketScope(scope: MarketScope): void {
  localStorage.setItem(STORAGE_KEY, scope);
}

export function belongsToScopeFromMeta(assetType: string, symbol: string, notes: string | null, scope: MarketScope): boolean {
  const accountType = inferIndiaAccountType(assetType, notes);
  const forexRaw = parseTaggedValue(notes, "Forex Segment");
  const forexSegment =
    forexRaw === "NSE_CURRENCY" || forexRaw === "NSE Currency"
      ? "NSE_CURRENCY"
      : forexRaw === "INTERNATIONAL" || forexRaw === "International"
        ? "INTERNATIONAL"
        : inferForexSegmentFromSymbol(symbol);
  const marketType = inferMarketType(accountType, symbol, forexSegment);
  return scope === "INDIAN" ? marketType === "IN" : marketType === "GLOBAL";
}

export function tradeBelongsToScope(trade: Trade, scope: MarketScope): boolean {
  return belongsToScopeFromMeta("stock", trade.symbol, trade.notes, scope);
}

export function filterTradesForScope(trades: Trade[], scope: MarketScope): Trade[] {
  return trades.filter((trade) => tradeBelongsToScope(trade, scope));
}

export function scopeDisplayLabel(scope: MarketScope): string {
  return scope === "INDIAN" ? "Indian Market (INR)" : "Forex Market (USD)";
}
