import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import ReactMarkdown from "react-markdown";
import { Star, TrendingDown, TrendingUp, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { TradeSide } from "@shared/trade";
import { useTradesStore } from "@/store/useTradesStore";
import {
  CRYPTO_SYMBOLS,
  FOREX_PAIRS,
  FUTURES_UNDERLYINGS,
  INDIA_ACCOUNT_PROFILES,
  NSE_BSE_STOCKS,
  OPTION_UNDERLYINGS,
  getStockExchange
} from "@/lib/indiaProfile";
import { getCurrencyConfig } from "@/config/currency";
import { TIMEFRAME_CONFIGS, getTimeframeConfigKey } from "@/config/timeframes";
import { inferForexSegmentFromSymbol, inferMarketType } from "@/lib/market";
import { buildPsychologyChecklistSectionFromItems, emptyTradeJournal, ensureJournalScreenshotKeys, extractPsychologyChecklistItems, upsertJournalInNotes, type PsychologyChecklistItem } from "@/lib/tradeJournal";
import type { MarketScope } from "@/lib/marketScope";

type AccountType = "stocks" | "options" | "futures" | "crypto" | "forex";
type TradeStatus = "open" | "closed";
type OptionType = "CE" | "PE";
type OptionTradeType = "Buy" | "Sell";
type StockSegment = "Intraday" | "Delivery" | "BTST";
type ForexInstrumentType = "pairs" | "commodities";

interface DraftState {
  accountType: AccountType;
  symbol: string;
  stockSegment: StockSegment;
  optionUnderlying: string;
  optionType: OptionType;
  optionTradeType: OptionTradeType;
  optionLotSize: string;
  optionLots: string;
  futuresUnderlying: string;
  futuresSegment: "NSE F&O" | "MCX";
  futuresContractMonth: string;
  futuresLotSize: string;
  futuresLots: string;
  forexPair: string;
  forexLots: string;
  cryptoSymbol: string;
  direction: TradeSide;
  entryDate: string;
  exitDate: string;
  entryPrice: string;
  exitPrice: string;
  quantity: string;
  marginUsed: string;
  rating: number;
  notes: string;
  psychologyChecklistItems: PsychologyChecklistItem[];
  psychologyChecklistSelected: string[];
  status: TradeStatus;
}

interface TradeEntryFormProps {
  marketScope: MarketScope;
  onCreateTrade: (payload: {
    symbol: string;
    side: TradeSide;
    quantity: number;
    entryPrice: number;
    exitPrice?: number | null;
    openedAt: string;
    closedAt?: string | null;
    notes?: string;
  }) => Promise<void>;
  onClose: () => void;
}

function defaultAccountTypeForScope(scope: MarketScope): AccountType {
  return scope === "INDIAN" ? "stocks" : "forex";
}

function allowedAccountTypesForScope(scope: MarketScope): AccountType[] {
  return scope === "INDIAN" ? ["stocks", "options", "futures"] : ["forex", "crypto"];
}

function nowDateTimeLocal() {
  return format(new Date(), "yyyy-MM-dd'T'HH:mm");
}

function toIso(value: string) {
  return new Date(value).toISOString();
}

function parseNumber(value: string): number | null {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function inferFuturesSegment(symbol: string): "NSE F&O" | "MCX" {
  const upper = symbol.trim().toUpperCase();
  const mcxSet = new Set(["GOLD", "GOLDM", "GOLDPETAL", "SILVER", "CRUDEOIL", "NATURALGAS", "COPPER", "ALUMINIUM", "ZINC"]);
  return mcxSet.has(upper) ? "MCX" : "NSE F&O";
}

export function TradeEntryForm({ marketScope, onCreateTrade, onClose }: TradeEntryFormProps) {
  const trades = useTradesStore((state) => state.trades);
  const allowedAccountTypes = useMemo(() => allowedAccountTypesForScope(marketScope), [marketScope]);
  const psychologySeedChecklist = useMemo(() => {
    const firstTrade = [...trades].sort((a, b) => new Date(a.openedAt).getTime() - new Date(b.openedAt).getTime())[0] ?? null;
    return extractPsychologyChecklistItems(firstTrade?.notes ?? null);
  }, [trades]);
  const [draft, setDraft] = useState<DraftState>(() => {
    const defaultAccountType = defaultAccountTypeForScope(marketScope);
    return {
      accountType: defaultAccountType,
      symbol: "",
      stockSegment: "Intraday",
      optionUnderlying: "NIFTY 50",
      optionType: "CE",
      optionTradeType: "Buy",
      optionLotSize: "65",
      optionLots: "1",
      futuresUnderlying: "NIFTY",
      futuresSegment: "NSE F&O",
      futuresContractMonth: "Current month",
      futuresLotSize: "50",
      futuresLots: "1",
      forexPair: "EUR/USD",
      forexLots: "1",
      cryptoSymbol: "BTC/USDT",
      direction: "long",
      entryDate: nowDateTimeLocal(),
      exitDate: nowDateTimeLocal(),
      entryPrice: "",
      exitPrice: "",
      quantity: "",
      marginUsed: "",
      rating: 0,
      notes: "",
      psychologyChecklistItems: psychologySeedChecklist,
      psychologyChecklistSelected: psychologySeedChecklist.filter((item) => item.checked).map((item) => item.label),
      status: "closed"
    };
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notesPreview, setNotesPreview] = useState(false);
  const [forexInstrumentType, setForexInstrumentType] = useState<ForexInstrumentType>("pairs");
  const [psychologyChecklistInput, setPsychologyChecklistInput] = useState("");
  const [screenshotFiles, setScreenshotFiles] = useState<Record<string, File | null>>({});
  const [screenshotDataUrls, setScreenshotDataUrls] = useState<Record<string, string | null>>({});
  const timeframeFileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const stockSuggestions = useMemo(() => {
    const q = draft.symbol.trim().toUpperCase();
    if (!q) return NSE_BSE_STOCKS.slice(0, 20);
    return NSE_BSE_STOCKS.filter((item) => item.includes(q)).slice(0, 20);
  }, [draft.symbol]);

  const futuresSuggestions = useMemo(() => {
    const q = draft.futuresUnderlying.trim().toUpperCase();
    if (!q) return FUTURES_UNDERLYINGS.slice(0, 24);
    return FUTURES_UNDERLYINGS.filter((item) => item.symbol.toUpperCase().includes(q)).slice(0, 24);
  }, [draft.futuresUnderlying]);

  const commoditySymbols = useMemo(() => new Set(["XAUUSD", "XAGUSD", "USOIL"]), []);

  const forexPairOptions = useMemo(() => {
    return FOREX_PAIRS.filter((item) => {
      const isCommodity = commoditySymbols.has(item.pair.toUpperCase());
      return forexInstrumentType === "commodities" ? isCommodity : !isCommodity;
    });
  }, [commoditySymbols, forexInstrumentType]);

  useEffect(() => {
    if (draft.accountType !== "forex") return;
    if (forexPairOptions.some((item) => item.pair === draft.forexPair)) return;
    if (!forexPairOptions.length) return;
    setField("forexPair", forexPairOptions[0].pair);
  }, [draft.accountType, draft.forexPair, forexPairOptions]);

  useEffect(() => {
    if (psychologySeedChecklist.length && draft.psychologyChecklistItems.length === 0) {
      setDraft((prev) => ({
        ...prev,
        psychologyChecklistItems: psychologySeedChecklist,
        psychologyChecklistSelected: psychologySeedChecklist.filter((item) => item.checked).map((item) => item.label)
      }));
    }
  }, [draft.psychologyChecklistItems.length, psychologySeedChecklist]);

  const livePnl = useMemo(() => {
    const entry = parseNumber(draft.entryPrice);
    const exit = parseNumber(draft.exitPrice);

    if (!entry || draft.status === "open" || !exit) return null;

    if (draft.accountType === "options") {
      const lotSize = parseNumber(draft.optionLotSize) ?? 0;
      const lots = parseNumber(draft.optionLots) ?? 0;
      const diff = draft.optionTradeType === "Buy" ? exit - entry : entry - exit;
      return diff * lotSize * lots;
    }

    if (draft.accountType === "futures") {
      const lotSize = parseNumber(draft.futuresLotSize) ?? 0;
      const lots = parseNumber(draft.futuresLots) ?? 0;
      const diff = draft.direction === "long" ? exit - entry : entry - exit;
      return diff * lotSize * lots;
    }

    if (draft.accountType === "forex") {
      const lots = parseNumber(draft.forexLots) ?? 0;
      const diff = draft.direction === "long" ? exit - entry : entry - exit;
      return diff * lots;
    }

    const qty = parseNumber(draft.quantity) ?? 0;
    const diff = draft.direction === "long" ? exit - entry : entry - exit;
    return diff * qty;
  }, [
    draft.accountType,
    draft.direction,
    draft.entryPrice,
    draft.exitPrice,
    draft.forexLots,
    draft.futuresLotSize,
    draft.futuresLots,
    draft.optionLotSize,
    draft.optionLots,
    draft.optionTradeType,
    draft.quantity,
    draft.status
  ]);

  const livePips = useMemo(() => {
    if (draft.accountType !== "forex") return null;
    const entry = parseNumber(draft.entryPrice);
    const exit = parseNumber(draft.exitPrice);
    if (!entry || !exit) return null;
    const multiplier = draft.forexPair.includes("JPY") ? 100 : 10000;
    return (exit - entry) * multiplier;
  }, [draft.accountType, draft.entryPrice, draft.exitPrice, draft.forexPair]);

  const forexSegment = inferForexSegmentFromSymbol(draft.forexPair);
  const marketType = useMemo(() => inferMarketType(draft.accountType, draft.accountType === "futures" ? draft.futuresUnderlying : draft.accountType === "forex" ? draft.forexPair : draft.symbol, forexSegment), [draft.accountType, draft.forexPair, draft.futuresUnderlying, draft.symbol, forexSegment]);
  const currencyConfig = useMemo(() => getCurrencyConfig(draft.accountType.toUpperCase(), draft.accountType === "futures" ? draft.futuresUnderlying : draft.accountType === "forex" ? draft.forexPair : draft.symbol, forexSegment), [draft.accountType, draft.forexPair, draft.futuresUnderlying, draft.symbol, forexSegment]);

  const timeframeSymbol = useMemo(() => {
    if (draft.accountType === "stocks") return draft.symbol;
    if (draft.accountType === "options") return draft.optionUnderlying;
    if (draft.accountType === "futures") return draft.futuresUnderlying;
    if (draft.accountType === "forex") return draft.forexPair;
    return draft.cryptoSymbol;
  }, [draft.accountType, draft.cryptoSymbol, draft.forexPair, draft.futuresUnderlying, draft.optionUnderlying, draft.symbol]);

  const timeframeConfig = useMemo(() => {
    const key = getTimeframeConfigKey(draft.accountType.toUpperCase(), timeframeSymbol);
    return TIMEFRAME_CONFIGS[key];
  }, [draft.accountType, timeframeSymbol]);

  const timeframeZones = timeframeConfig.zones;

  useEffect(() => {
    if (psychologySeedChecklist.length && draft.psychologyChecklistItems.length === 0) {
      setDraft((prev) => ({
        ...prev,
        psychologyChecklistItems: psychologySeedChecklist,
        psychologyChecklistSelected: psychologySeedChecklist.filter((item) => item.checked).map((item) => item.label)
      }));
    }
  }, [draft.psychologyChecklistItems.length, psychologySeedChecklist]);

  useEffect(() => {
    setScreenshotFiles((prev) => {
      const next: Record<string, File | null> = {};
      for (const tf of timeframeZones) next[tf] = prev[tf] ?? null;
      return next;
    });
    setScreenshotDataUrls((prev) => {
      const next: Record<string, string | null> = {};
      for (const tf of timeframeZones) next[tf] = prev[tf] ?? null;
      return next;
    });
  }, [timeframeZones]);

  const screenshotPreviews = useMemo(
    () =>
      timeframeZones
        .map((tf) => {
          const file = screenshotFiles[tf] ?? null;
          const dataUrl = screenshotDataUrls[tf] ?? null;
          if (!file || !dataUrl) return null;
          return { tf, file, url: dataUrl };
        })
        .filter((item): item is { tf: string; file: File; url: string } => item !== null),
    [screenshotDataUrls, screenshotFiles, timeframeZones]
  );

  useEffect(() => {
    if (allowedAccountTypes.includes(draft.accountType)) return;
    handleAccountTypeChange(defaultAccountTypeForScope(marketScope));
  }, [allowedAccountTypes, draft.accountType, marketScope]);

  function setField<K extends keyof DraftState>(key: K, value: DraftState[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  function togglePsychologyItem(item: string) {
    setDraft((prev) => ({
      ...prev,
      psychologyChecklistSelected: prev.psychologyChecklistSelected.includes(item)
        ? prev.psychologyChecklistSelected.filter((entry) => entry !== item)
        : [...prev.psychologyChecklistSelected, item]
    }));
  }

  function addPsychologyItem(rawValue: string) {
    const value = rawValue.trim();
    if (!value) return;

    setDraft((prev) => {
      const nextItems = prev.psychologyChecklistItems.some((item) => item.label === value)
        ? prev.psychologyChecklistItems
        : [...prev.psychologyChecklistItems, { label: value, checked: true }];
      const nextSelected = prev.psychologyChecklistSelected.includes(value) ? prev.psychologyChecklistSelected : [...prev.psychologyChecklistSelected, value];
      return { ...prev, psychologyChecklistItems: nextItems, psychologyChecklistSelected: nextSelected };
    });
  }

  function removePsychologyItem(value: string) {
    setDraft((prev) => ({
      ...prev,
      psychologyChecklistItems: prev.psychologyChecklistItems.filter((item) => item.label !== value),
      psychologyChecklistSelected: prev.psychologyChecklistSelected.filter((item) => item !== value)
    }));
  }

  async function setTimeframeFile(tf: string, file: File | null) {
    if (!file || !file.type.startsWith("image/")) return;
    setScreenshotFiles((prev) => ({ ...prev, [tf]: file }));
    const dataUrl = await fileToDataUrl(file);
    setScreenshotDataUrls((prev) => ({ ...prev, [tf]: dataUrl }));
  }

  function clearTimeframeFile(tf: string) {
    setScreenshotFiles((prev) => ({ ...prev, [tf]: null }));
    setScreenshotDataUrls((prev) => ({ ...prev, [tf]: null }));
  }

  function handleAccountTypeChange(nextType: AccountType) {
    if (!allowedAccountTypes.includes(nextType)) return;
    const profile = INDIA_ACCOUNT_PROFILES.find((item) => item.id === nextType);
    setDraft((prev) => ({
      ...prev,
      accountType: nextType,
      direction: "long",
      quantity: nextType === "options" || nextType === "futures" || nextType === "forex" ? "" : prev.quantity,
      futuresSegment: inferFuturesSegment(prev.futuresUnderlying),
      notes: prev.notes,
      optionLotSize:
        nextType === "options"
          ? String(OPTION_UNDERLYINGS.find((item) => item.symbol === prev.optionUnderlying)?.lotSize ?? 65)
          : prev.optionLotSize,
      futuresLotSize:
        nextType === "futures"
          ? String(FUTURES_UNDERLYINGS.find((item) => item.symbol === prev.futuresUnderlying)?.lotSize ?? 50)
          : prev.futuresLotSize,
      symbol: nextType === "stocks" ? prev.symbol : profile?.name ?? prev.symbol
    }));
  }

  function validate() {
    const nextErrors: Record<string, string> = {};
    const entryPrice = parseNumber(draft.entryPrice);
    const exitPrice = parseNumber(draft.exitPrice);

    if (!draft.entryDate) nextErrors.entryDate = "Entry date/time is required.";
    if (draft.status === "closed" && !draft.exitDate) nextErrors.exitDate = "Exit date/time is required for closed trades.";
    if (!entryPrice || entryPrice <= 0) nextErrors.entryPrice = "Entry price must be greater than 0.";
    if (draft.status === "closed" && (!exitPrice || exitPrice <= 0)) {
      nextErrors.exitPrice = "Exit price must be greater than 0 for closed trades.";
    }

    if (draft.accountType === "stocks") {
      if (!draft.symbol.trim()) nextErrors.symbol = "Symbol is required.";
      const qty = parseNumber(draft.quantity);
      if (!qty || qty <= 0) nextErrors.quantity = "Quantity must be greater than 0.";
    }

    if (draft.accountType === "options") {
      if (!draft.optionUnderlying.trim()) nextErrors.optionUnderlying = "Underlying is required.";
      if (!parseNumber(draft.optionLots)) nextErrors.optionLots = "Number of lots is required.";
    }

    if (draft.accountType === "futures") {
      if (!draft.futuresUnderlying.trim()) nextErrors.futuresUnderlying = "Underlying is required.";
      if (!parseNumber(draft.futuresLots)) nextErrors.futuresLots = "Number of lots is required.";
    }

    if (draft.accountType === "forex") {
      if (!draft.forexPair) nextErrors.forexPair = "Pair is required.";
      if (!parseNumber(draft.forexLots)) nextErrors.forexLots = "Number of lots is required.";
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  function buildNotes() {
    const lines: string[] = [];
    const exchange = draft.accountType === "stocks" ? getStockExchange(draft.symbol) : null;

    lines.push(draft.notes.trim());

    const psychologySection = buildPsychologyChecklistSectionFromItems(
      draft.psychologyChecklistItems.map((item) => ({ label: item.label, checked: draft.psychologyChecklistSelected.includes(item.label) }))
    );
    if (psychologySection) lines.push(psychologySection);

    lines.push(`Account Type: ${draft.accountType}`);
    lines.push(`Asset: ${draft.accountType === "stocks" ? "stock" : draft.accountType === "options" ? "option" : draft.accountType}`);
    lines.push(`Market Type: ${marketType}`);
    lines.push(`Currency Code: ${currencyConfig.code}`);

    if (draft.accountType === "stocks") {
      lines.push(`Segment: ${draft.stockSegment}`);
      lines.push(`Exchange: ${exchange}`);
    }

    if (draft.accountType === "options") {
      lines.push(`Underlying: ${draft.optionUnderlying}`);
      lines.push(`Option Type: ${draft.optionType}`);
      lines.push(`Trade Type: ${draft.optionTradeType}`);
      lines.push(`Lot Size: ${draft.optionLotSize}`);
      lines.push(`Lots: ${draft.optionLots}`);
      lines.push(`Entry Premium: ${draft.entryPrice}`);
      lines.push(`Exit Premium: ${draft.exitPrice}`);
    }

    if (draft.accountType === "futures") {
      lines.push(`Underlying: ${draft.futuresUnderlying}`);
      lines.push(`Segment: ${draft.futuresSegment}`);
      lines.push(`Contract Month: ${draft.futuresContractMonth}`);
      lines.push(`Lot Size: ${draft.futuresLotSize}`);
      lines.push(`Lots: ${draft.futuresLots}`);
      if (["GOLD", "GOLDM", "GOLDPETAL", "SILVER", "CRUDEOIL"].includes(draft.futuresUnderlying.toUpperCase())) {
        lines.push("Commodity Segment: MCX Commodity");
      }
      if (draft.marginUsed) lines.push(`Margin Used: ${draft.marginUsed}`);
    }

    if (draft.accountType === "crypto") {
      lines.push(`Symbol: ${draft.cryptoSymbol}`);
    }

    if (draft.accountType === "forex") {
      lines.push(`Pair: ${draft.forexPair}`);
      lines.push(`Lots: ${draft.forexLots}`);
      if (livePips !== null) lines.push(`Pips: ${livePips.toFixed(2)}`);
    }

    const screenshotLines = timeframeZones
      .map((tf) => {
        const file = screenshotFiles[tf];
        return file ? `${tf}: ${file.name}` : null;
      })
      .filter((line): line is string => line !== null);
    if (screenshotLines.length) lines.push(`Screenshots: ${screenshotLines.join(", ")}`);
    if (draft.rating > 0) lines.push(`Rating: ${draft.rating}/5`);
    lines.push(`Status: ${draft.status}`);

    const base = lines.filter((line) => line.trim().length > 0).join("\n");
    const journal = ensureJournalScreenshotKeys(emptyTradeJournal(), timeframeZones);
    journal.pre.screenshots = timeframeZones.reduce<Record<string, string | null>>((acc, tf) => {
      acc[tf] = screenshotDataUrls[tf] ?? null;
      return acc;
    }, {});
    return upsertJournalInNotes(base, journal);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validate()) return;

    const entry = Number(draft.entryPrice);
    const exit = draft.status === "closed" ? Number(draft.exitPrice) : null;

    const side: TradeSide =
      draft.accountType === "options"
        ? draft.optionTradeType === "Buy"
          ? "long"
          : "short"
        : draft.direction;

    let quantity = Number(draft.quantity || "0");
    let symbol = draft.symbol.trim().toUpperCase();

    if (draft.accountType === "options") {
      quantity = Number(draft.optionLotSize) * Number(draft.optionLots);
      symbol = `${draft.optionUnderlying.toUpperCase()} ${draft.optionType}`;
    } else if (draft.accountType === "futures") {
      quantity = Number(draft.futuresLotSize) * Number(draft.futuresLots);
      symbol = draft.futuresUnderlying.toUpperCase();
    } else if (draft.accountType === "crypto") {
      symbol = draft.cryptoSymbol;
      quantity = Number(draft.quantity || "0");
    } else if (draft.accountType === "forex") {
      symbol = draft.forexPair;
      quantity = Number(draft.forexLots);
    }

    setIsSubmitting(true);
    try {
      await onCreateTrade({
        symbol,
        side,
        quantity,
        entryPrice: entry,
        exitPrice: exit,
        openedAt: toIso(draft.entryDate),
        closedAt: draft.status === "closed" ? toIso(draft.exitDate) : null,
        notes: buildNotes()
      });
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleFormKeyDown(event: React.KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Enter") return;
    if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;

    const target = event.target as HTMLElement | null;
    if (!target) return;

    const tagName = target.tagName;
    if (tagName === "TEXTAREA") return;

    event.preventDefault();
    if (typeof target.blur === "function") target.blur();
  }

  const accountProfile = INDIA_ACCOUNT_PROFILES.find((item) => item.id === draft.accountType);
  const visibleProfiles = INDIA_ACCOUNT_PROFILES.filter((item) => allowedAccountTypes.includes(item.id));

  return (
    <form className="space-y-4" onSubmit={handleSubmit} onKeyDown={handleFormKeyDown}>
      <Card>
        <CardHeader>
          <CardTitle>Account Type</CardTitle>
          <CardDescription>
            {marketScope === "INDIAN"
              ? "Indian mode: choose Stocks, Options, or Futures."
              : "Forex mode: choose Bitcoin/Crypto, Commodities, or Forex."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 md:grid-cols-3">
            {marketScope === "FOREX" ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setForexInstrumentType("pairs");
                    handleAccountTypeChange("forex");
                  }}
                  className={[
                    "rounded-lg border p-3 text-left text-sm transition",
                    draft.accountType === "forex" && forexInstrumentType === "pairs" ? "border-primary bg-primary/10" : "hover:bg-muted"
                  ].join(" ")}
                >
                  <p className="font-semibold">Forex</p>
                  <p className="text-xs text-muted-foreground">Major and minor currency pairs</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForexInstrumentType("commodities");
                    handleAccountTypeChange("forex");
                  }}
                  className={[
                    "rounded-lg border p-3 text-left text-sm transition",
                    draft.accountType === "forex" && forexInstrumentType === "commodities" ? "border-primary bg-primary/10" : "hover:bg-muted"
                  ].join(" ")}
                >
                  <p className="font-semibold">Commodities</p>
                  <p className="text-xs text-muted-foreground">XAUUSD, XAGUSD, USOIL</p>
                </button>
                <button
                  type="button"
                  onClick={() => handleAccountTypeChange("crypto")}
                  className={[
                    "rounded-lg border p-3 text-left text-sm transition",
                    draft.accountType === "crypto" ? "border-primary bg-primary/10" : "hover:bg-muted"
                  ].join(" ")}
                >
                  <p className="font-semibold">Bitcoin / Crypto</p>
                  <p className="text-xs text-muted-foreground">BTC, ETH and other crypto symbols</p>
                </button>
              </>
            ) : (
              visibleProfiles.map((profile) => {
                const active = draft.accountType === profile.id;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => handleAccountTypeChange(profile.id)}
                    className={[
                      "rounded-lg border p-3 text-left text-sm transition",
                      active ? "border-primary bg-primary/10" : "hover:bg-muted"
                    ].join(" ")}
                  >
                    <p className="font-semibold">{profile.name}</p>
                    <p className="text-xs text-muted-foreground">{profile.description}</p>
                  </button>
                );
              })
            )}
          </div>
          {accountProfile ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Theme color: <span className="font-semibold" style={{ color: accountProfile.color }}>{accountProfile.color}</span>
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Instrument</CardTitle>
          <CardDescription>Account-specific symbol and contract configuration.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {draft.accountType === "stocks" ? (
            <>
              <div className="space-y-2 lg:col-span-2">
                <Label>Symbol (NSE/BSE)</Label>
                <Input list="stock-symbols" value={draft.symbol} onChange={(e) => setField("symbol", e.target.value.toUpperCase())} placeholder="RELIANCE or BSE code" />
                <datalist id="stock-symbols">
                  {stockSuggestions.map((symbol) => (
                    <option key={symbol} value={symbol} />
                  ))}
                </datalist>
                {draft.symbol ? (
                  <Badge variant="outline">{getStockExchange(draft.symbol)}</Badge>
                ) : null}
                {errors.symbol ? <p className="text-xs text-red-600">{errors.symbol}</p> : null}
              </div>
              <div className="space-y-2">
                <Label>Segment</Label>
                <div className="grid grid-cols-3 gap-2">
                  {(["Intraday", "Delivery", "BTST"] as const).map((seg) => (
                    <button key={seg} type="button" className={["rounded border px-2 py-2 text-xs", draft.stockSegment === seg ? "bg-primary/10 border-primary" : "hover:bg-muted"].join(" ")} onClick={() => setField("stockSegment", seg)}>
                      {seg}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : null}

          {draft.accountType === "options" ? (
            <>
              <div className="space-y-2 lg:col-span-2">
                <Label>Underlying</Label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {OPTION_UNDERLYINGS.map((item) => {
                    const active = draft.optionUnderlying === item.symbol;
                    return (
                      <button
                        key={item.symbol}
                        type="button"
                        onClick={() => {
                          setField("optionUnderlying", item.symbol);
                          setField("optionLotSize", String(item.lotSize));
                        }}
                        className={[
                          "rounded-lg border px-3 py-2 text-left transition",
                          active ? "border-primary bg-primary/10" : "border-border hover:bg-muted"
                        ].join(" ")}
                      >
                        <p className="text-sm font-semibold">{item.symbol}</p>
                        <p className="text-xs text-muted-foreground">Lot Size: {item.lotSize}</p>
                      </button>
                    );
                  })}
                </div>
                {errors.optionUnderlying ? <p className="text-xs text-red-600">{errors.optionUnderlying}</p> : null}
              </div>
              <div className="space-y-2">
                <Label>Option Type</Label>
                <div className="grid grid-cols-2 gap-2">
                  {(["CE", "PE"] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={[
                        "rounded border px-3 py-2 font-semibold transition-colors",
                        draft.optionType === value
                          ? value === "CE"
                            ? "border-sky-600 bg-sky-100 text-sky-900"
                            : "border-orange-600 bg-orange-100 text-orange-900"
                          : "border-slate-300 text-slate-700 hover:bg-slate-50"
                      ].join(" ")}
                      onClick={() => setField("optionType", value)}
                    >
                      {value}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <Label>Trade Type</Label>
                <div className="grid grid-cols-2 gap-2">
                  {(["Buy", "Sell"] as const).map((value) => (
                    <button key={value} type="button" className={["rounded border px-3 py-2", draft.optionTradeType === value ? "border-primary bg-primary/10" : "hover:bg-muted"].join(" ")} onClick={() => setField("optionTradeType", value)}>{value}</button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <Label>Lot Size</Label>
                <Input type="number" value={draft.optionLotSize} onChange={(e) => setField("optionLotSize", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Lots</Label>
                <Input type="number" value={draft.optionLots} onChange={(e) => setField("optionLots", e.target.value)} />
                {errors.optionLots ? <p className="text-xs text-red-600">{errors.optionLots}</p> : null}
              </div>
            </>
          ) : null}

          {draft.accountType === "futures" ? (
            <>
              <div className="space-y-2 lg:col-span-2">
                <Label>Underlying</Label>
                <Input list="futures-underlying" value={draft.futuresUnderlying} onChange={(e) => {
                  const next = e.target.value.toUpperCase();
                  const lot = FUTURES_UNDERLYINGS.find((item) => item.symbol === next)?.lotSize;
                  setDraft((prev) => ({ ...prev, futuresUnderlying: next, futuresSegment: inferFuturesSegment(next), futuresLotSize: lot ? String(lot) : prev.futuresLotSize }));
                }} />
                <datalist id="futures-underlying">
                  {futuresSuggestions.map((item) => (
                    <option key={item.symbol} value={item.symbol}>{item.symbol} ({item.segment})</option>
                  ))}
                </datalist>
                {errors.futuresUnderlying ? <p className="text-xs text-red-600">{errors.futuresUnderlying}</p> : null}
                {draft.futuresUnderlying.toUpperCase() === "GOLD" || draft.futuresUnderlying.toUpperCase() === "GOLDM" || draft.futuresUnderlying.toUpperCase() === "GOLDPETAL" ? (
                  <p className="text-xs text-muted-foreground">MCX Gold ({currencyConfig.symbol})</p>
                ) : null}
              </div>
              <div className="space-y-2">
                <Label>Segment</Label>
                <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={draft.futuresSegment} onChange={(e) => setField("futuresSegment", e.target.value as "NSE F&O" | "MCX")}>
                  <option value="NSE F&O">NSE F&amp;O</option>
                  <option value="MCX">MCX</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label>Contract Month</Label>
                <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={draft.futuresContractMonth} onChange={(e) => setField("futuresContractMonth", e.target.value)}>
                  <option>Current month</option>
                  <option>Next month</option>
                  <option>Far month</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label>Lot Size</Label>
                <Input type="number" value={draft.futuresLotSize} onChange={(e) => setField("futuresLotSize", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Lots</Label>
                <Input type="number" value={draft.futuresLots} onChange={(e) => setField("futuresLots", e.target.value)} />
                {errors.futuresLots ? <p className="text-xs text-red-600">{errors.futuresLots}</p> : null}
              </div>
              <div className="space-y-2">
                <Label>Margin Used (optional)</Label>
                <Input type="number" value={draft.marginUsed} onChange={(e) => setField("marginUsed", e.target.value)} />
              </div>
            </>
          ) : null}

          {draft.accountType === "crypto" ? (
            <>
              <div className="space-y-2">
                <Label>Symbol</Label>
                <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={draft.cryptoSymbol} onChange={(e) => setField("cryptoSymbol", e.target.value)}>
                  {CRYPTO_SYMBOLS.map((symbol) => (
                    <option key={symbol} value={symbol}>{symbol}</option>
                  ))}
                </select>
              </div>
            </>
          ) : null}

          {draft.accountType === "forex" ? (
            <>
              <div className="space-y-2 lg:col-span-2">
                <Label>Pair</Label>
                <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={draft.forexPair} onChange={(e) => setField("forexPair", e.target.value)}>
                  {forexPairOptions.map((item) => (
                    <option key={item.pair} value={item.pair}>{item.pair}</option>
                  ))}
                </select>
                {errors.forexPair ? <p className="text-xs text-red-600">{errors.forexPair}</p> : null}
                {draft.forexPair.toUpperCase() === "XAUUSD" ? <p className="text-xs text-muted-foreground">Gold Spot (USD)</p> : null}
                {draft.forexPair.toUpperCase() === "XAGUSD" ? <p className="text-xs text-muted-foreground">Silver Spot (USD)</p> : null}
                {draft.forexPair.toUpperCase() === "USOIL" ? <p className="text-xs text-muted-foreground">Crude Oil (USD)</p> : null}
              </div>
              <div className="space-y-2">
                <Label>Lots</Label>
                <Input type="number" value={draft.forexLots} onChange={(e) => setField("forexLots", e.target.value)} />
                {errors.forexLots ? <p className="text-xs text-red-600">{errors.forexLots}</p> : null}
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Execution & P&L</CardTitle>
          <CardDescription>Entry/exit, direction, and live P&L preview.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <Label>Direction</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={[
                  "rounded-lg border px-3 py-2 text-sm font-bold",
                  draft.direction === "long" ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "hover:bg-muted"
                ].join(" ")}
                onClick={() => setField("direction", "long")}
              >
                <span className="inline-flex items-center gap-2"><TrendingUp className="h-4 w-4" />Long</span>
              </button>
              <button
                type="button"
                className={[
                  "rounded-lg border px-3 py-2 text-sm font-bold",
                  draft.direction === "short" ? "border-red-500 bg-red-50 text-red-700" : "hover:bg-muted"
                ].join(" ")}
                onClick={() => setField("direction", "short")}
              >
                <span className="inline-flex items-center gap-2"><TrendingDown className="h-4 w-4" />Short</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Entry Date/Time</Label>
            <Input type="datetime-local" value={draft.entryDate} onChange={(e) => setField("entryDate", e.target.value)} />
            {errors.entryDate ? <p className="text-xs text-red-600">{errors.entryDate}</p> : null}
          </div>

          <div className="space-y-2">
            <Label>Exit Date/Time</Label>
            <Input type="datetime-local" value={draft.exitDate} disabled={draft.status === "open"} onChange={(e) => setField("exitDate", e.target.value)} />
            {errors.exitDate ? <p className="text-xs text-red-600">{errors.exitDate}</p> : null}
          </div>

          <div className="space-y-2">
            <Label>Status</Label>
            <div className="grid grid-cols-2 gap-2">
              {(["open", "closed"] as const).map((status) => (
                <button key={status} type="button" className={["rounded-lg border px-3 py-2 text-sm font-semibold", draft.status === status ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"].join(" ")} onClick={() => setField("status", status)}>
                  {status[0].toUpperCase() + status.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Entry Price ({currencyConfig.symbol})</Label>
            <div className="flex overflow-hidden rounded-md border">
              <span className="inline-flex items-center bg-muted px-3 text-sm text-muted-foreground">{currencyConfig.symbol}</span>
              <input className="h-10 w-full bg-background px-3 text-sm" type="number" step="0.0001" value={draft.entryPrice} onChange={(e) => setField("entryPrice", e.target.value)} />
            </div>
            {errors.entryPrice ? <p className="text-xs text-red-600">{errors.entryPrice}</p> : null}
          </div>

          <div className="space-y-2">
            <Label>Exit Price ({currencyConfig.symbol})</Label>
            <div className="flex overflow-hidden rounded-md border">
              <span className="inline-flex items-center bg-muted px-3 text-sm text-muted-foreground">{currencyConfig.symbol}</span>
              <input className="h-10 w-full bg-background px-3 text-sm" type="number" step="0.0001" value={draft.exitPrice} disabled={draft.status === "open"} onChange={(e) => setField("exitPrice", e.target.value)} />
            </div>
            {errors.exitPrice ? <p className="text-xs text-red-600">{errors.exitPrice}</p> : null}
          </div>

          {draft.accountType === "stocks" || draft.accountType === "crypto" ? (
            <div className="space-y-2">
              <Label>{draft.accountType === "stocks" ? "Quantity (shares)" : "Quantity (coin units)"}</Label>
              <Input type="number" step="0.0001" value={draft.quantity} onChange={(e) => setField("quantity", e.target.value)} />
              {errors.quantity ? <p className="text-xs text-red-600">{errors.quantity}</p> : null}
            </div>
          ) : null}

          <div className="lg:col-span-4">
            <div
              className={[
                "rounded-xl border p-3 transition-colors",
                livePnl === null
                  ? "border-slate-200 bg-slate-50"
                  : livePnl > 0
                    ? "border-cyan-400 bg-cyan-50"
                    : livePnl < 0
                      ? "border-rose-400 bg-rose-50"
                      : "border-amber-400 bg-amber-50"
              ].join(" ")}
            >
              <p className={["text-xs uppercase tracking-wide", livePnl === null ? "text-slate-500" : "text-slate-700"].join(" ")}>Live P&L Preview</p>
              {livePnl !== null ? (
                <>
                  <p className={["text-2xl font-black", livePnl > 0 ? "text-cyan-900" : livePnl < 0 ? "text-rose-900" : "text-amber-900"].join(" ")}>
                    {currencyConfig.format(livePnl)}
                  </p>
                  {draft.accountType === "forex" && livePips !== null ? <p className="text-sm text-slate-600">Pip difference: {livePips.toFixed(2)}</p> : null}
                  {draft.accountType === "options" && parseNumber(draft.optionLotSize) && parseNumber(draft.optionLots) ? (
                    <p className="text-sm text-slate-600">Per-lot P&L: {currencyConfig.format(livePnl / (Number(draft.optionLots) || 1))}</p>
                  ) : null}
                </>
              ) : (
                <p className="text-sm text-slate-500">Enter entry and exit prices to preview P&L.</p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Context</CardTitle>
          <CardDescription>Notes, checklists, screenshots, and rating.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Trade Rating</Label>
            <div className="flex gap-1">
              {Array.from({ length: 5 }, (_, idx) => idx + 1).map((star) => (
                <button key={star} type="button" onClick={() => setField("rating", star)} aria-label={`Set rating ${star}`}>
                  <Star className={["h-6 w-6", draft.rating >= star ? "fill-amber-400 text-amber-500" : "text-muted-foreground"].join(" ")} />
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <ChecklistOptions
              title="Psycology"
              options={draft.psychologyChecklistItems.map((item) => item.label)}
              selected={draft.psychologyChecklistSelected}
              addInputValue={psychologyChecklistInput}
              onAddInputChange={setPsychologyChecklistInput}
              onToggle={togglePsychologyItem}
              onRemoveOption={removePsychologyItem}
              onAddOption={() => {
                addPsychologyItem(psychologyChecklistInput);
                setPsychologyChecklistInput("");
              }}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Notes (Markdown)</Label>
              <Button type="button" variant="outline" size="sm" onClick={() => setNotesPreview((prev) => !prev)}>
                {notesPreview ? "Edit" : "Preview"}
              </Button>
            </div>
            {notesPreview ? (
              <div className="prose prose-sm max-w-none rounded-md border bg-background p-3">
                <ReactMarkdown>{draft.notes || "_No notes yet._"}</ReactMarkdown>
              </div>
            ) : (
              <Textarea rows={7} placeholder="Write your setup and post-trade review..." value={draft.notes} onChange={(e) => setField("notes", e.target.value)} />
            )}
          </div>

          <div className="space-y-2">
            <Label>Screenshots By Timeframe</Label>
            <p className="text-xs text-muted-foreground">Upload one image for each timeframe below.</p>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {timeframeZones.map((tf) => {
                const preview = screenshotPreviews.find((item) => item.tf === tf) ?? null;
                return (
                  <div key={tf} className="space-y-2 rounded-xl border bg-card p-3">
                    <div className="rounded-md border bg-muted/30 px-3 py-2">
                      <p className="text-sm font-bold">{tf} Timeframe</p>
                      <p className="text-xs text-muted-foreground">Upload for {tf}</p>
                    </div>
                    <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-dashed bg-muted/20">
                      {preview ? (
                        <>
                          <img src={preview.url} alt={preview.file.name} className="h-full w-full object-contain bg-black/5" />
                          <button type="button" className="absolute right-2 top-2 rounded-full bg-black/60 p-1 text-white" onClick={() => clearTimeframeFile(tf)}>
                            <X className="h-3 w-3" />
                          </button>
                        </>
                      ) : (
                        <button type="button" className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted-foreground" onClick={() => timeframeFileRefs.current[tf]?.click()}>
                          <Upload className="h-4 w-4" />
                          <span className="text-xs font-medium">Upload {tf} screenshot</span>
                        </button>
                      )}
                      <input
                        ref={(node) => {
                          timeframeFileRefs.current[tf] = node;
                        }}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(event) => {
                          void setTimeframeFile(tf, event.target.files?.[0] ?? null);
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-end gap-2 border-t pt-3">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving..." : "Save Trade"}</Button>
      </div>
    </form>
  );
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read screenshot file"));
    reader.readAsDataURL(file);
  });
}

function ChecklistOptions({
  title,
  options,
  selected,
  addInputValue,
  onAddInputChange,
  onToggle,
  onRemoveOption,
  onAddOption
}: {
  title: string;
  options: string[];
  selected: string[];
  addInputValue: string;
  onAddInputChange: (value: string) => void;
  onToggle: (item: string) => void;
  onRemoveOption: (item: string) => void;
  onAddOption: () => void;
}) {
  return (
    <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
      <Label>{title}</Label>
      <div className="space-y-2">
        {options.map((item) => {
          const checked = selected.includes(item);
          return (
            <div key={`${title}-${item}`} className="flex items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggle(item)}
                  className="h-4 w-4 rounded border"
                />
                <span>{item}</span>
              </label>
              <Button type="button" variant="outline" className="h-7 px-2 text-xs" onClick={() => onRemoveOption(item)}>
                Remove
              </Button>
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <Input
          value={addInputValue}
          onChange={(e) => onAddInputChange(e.target.value)}
          placeholder="Add custom checklist item"
        />
        <Button type="button" variant="outline" onClick={onAddOption}>Add</Button>
      </div>
    </div>
  );
}
