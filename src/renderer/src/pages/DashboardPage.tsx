import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  addDays,
  endOfDay,
  endOfMonth,
  endOfWeek,
  endOfYear,
  format,
  isAfter,
  isBefore,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfWeek,
  startOfYear
} from "date-fns";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { useTradesStore } from "@/store/useTradesStore";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { inferIndiaAccountType, parseTaggedValue, parseTradeMeta } from "@/lib/indiaProfile";
import { tradeJournalCompletionFromNotes, type JournalCompletionState } from "@/lib/tradeJournal";
import { formatCompactCurrency, getCurrencyConfig } from "@/config/currency";
import { inferForexSegmentFromSymbol, inferMarketType } from "@/lib/market";
import { loadSettings } from "@/lib/appSettings";
import type { MarketScope } from "@/lib/marketScope";
import type { Trade } from "@shared/trade";

type RangePreset = "week" | "month" | "year" | "all" | "custom";
type AccountView = "all" | "stocks" | "options" | "futures" | "crypto" | "forex";

interface EnrichedTrade {
  id: number;
  symbol: string;
  side: "long" | "short";
  qty: number;
  entry: number;
  exit: number | null;
  opened: Date;
  closed: Date | null;
  pnl: number | null;
  notes: string;
  accountType: AccountView;
  meta: ReturnType<typeof parseTradeMeta>;
  marketType: "IN" | "GLOBAL";
  forexSegment: "NSE_CURRENCY" | "INTERNATIONAL";
}

export function DashboardPage({ tradesOverride, marketScope }: { tradesOverride?: Trade[]; marketScope?: MarketScope }) {
  const settings = loadSettings();
  const storeTrades = useTradesStore((s) => s.trades);
  const trades = tradesOverride ?? storeTrades;
  const loading = useTradesStore((s) => s.loading);
  const [preset, setPreset] = useState<RangePreset>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [accountView, setAccountView] = useState<AccountView>("all");

  const allTrades = useMemo<EnrichedTrade[]>(() => {
    return trades.map((trade) => {
      const opened = parseISO(trade.openedAt);
      const closed = trade.closedAt ? parseISO(trade.closedAt) : null;
      const pnl =
        trade.exitPrice === null
          ? null
          : trade.side === "long"
            ? (trade.exitPrice - trade.entryPrice) * trade.quantity
            : (trade.entryPrice - trade.exitPrice) * trade.quantity;
      const accountType = inferIndiaAccountType("stock", trade.notes) as AccountView;
      const forexSegmentRaw = parseTaggedValue(trade.notes, "Forex Segment");
      const forexSegment = forexSegmentRaw === "NSE_CURRENCY" || forexSegmentRaw === "NSE Currency" ? "NSE_CURRENCY" : forexSegmentRaw === "INTERNATIONAL" || forexSegmentRaw === "International" ? "INTERNATIONAL" : inferForexSegmentFromSymbol(trade.symbol);
      const marketType = inferMarketType(accountType, trade.symbol, forexSegment);

      return {
        id: trade.id,
        symbol: trade.symbol,
        side: trade.side,
        qty: trade.quantity,
        entry: trade.entryPrice,
        exit: trade.exitPrice,
        opened,
        closed,
        pnl,
        notes: trade.notes ?? "",
        accountType,
        meta: parseTradeMeta("stock", trade.notes),
        marketType,
        forexSegment
      };
    });
  }, [trades]);

  const range = useMemo(() => {
    const now = new Date();
    if (preset === "week") return { from: startOfWeek(now, { weekStartsOn: 1 }), to: endOfWeek(now, { weekStartsOn: 1 }) };
    if (preset === "month") return { from: startOfMonth(now), to: endOfMonth(now) };
    if (preset === "year") return { from: startOfYear(now), to: endOfYear(now) };
    if (preset === "custom") {
      return {
        from: customFrom ? startOfDay(new Date(customFrom)) : null,
        to: customTo ? endOfDay(new Date(customTo)) : null
      };
    }
    return { from: null, to: null };
  }, [customFrom, customTo, preset]);

  const filteredTrades = useMemo(() => {
    return allTrades.filter((trade) => {
      if (accountView !== "all" && trade.accountType !== accountView) return false;
      if (range.from && isBefore(trade.opened, range.from)) return false;
      if (range.to && isAfter(trade.opened, range.to)) return false;
      return true;
    });
  }, [accountView, allTrades, range.from, range.to]);

  const closedTrades = useMemo(() => filteredTrades.filter((trade) => trade.closed && trade.pnl !== null), [filteredTrades]);

  const kpis = useMemo(() => {
    const pnlValues = closedTrades.map((trade) => trade.pnl ?? 0);
    const wins = pnlValues.filter((v) => v > 0);
    const losses = pnlValues.filter((v) => v < 0);
    const netPnl = pnlValues.reduce((acc, v) => acc + v, 0);
    const winRate = closedTrades.length ? (wins.length / closedTrades.length) * 100 : 0;

    const totalLots = closedTrades.reduce((acc, trade) => acc + (trade.meta.lots ?? 0), 0);
    const avgPnlPerLot = totalLots > 0 ? netPnl / totalLots : 0;
    const premiumBought = closedTrades.reduce((acc, trade) => acc + (trade.meta.premiumBought ?? 0), 0);
    const premiumSold = closedTrades.reduce((acc, trade) => acc + (trade.meta.premiumSold ?? 0), 0);
    const leverageValues = closedTrades.map((trade) => trade.meta.leverage).filter((value): value is number => value !== null);
    const avgLeverage = leverageValues.length ? leverageValues.reduce((a, b) => a + b, 0) / leverageValues.length : 0;
    const totalPips = closedTrades.reduce((acc, trade) => acc + (trade.meta.pips ?? 0), 0);
    const totalCharges = closedTrades.reduce((acc, trade) => {
      const brokerage = Number((trade.notes.match(/Brokerage:\s*([\d.]+)/i)?.[1] ?? "0"));
      const stt = Number((trade.notes.match(/STT:\s*([\d.]+)/i)?.[1] ?? "0"));
      return acc + brokerage + stt;
    }, 0);

    return {
      netPnl,
      winRate,
      totalTrades: filteredTrades.length,
      totalLots,
      avgPnlPerLot,
      premiumBought,
      premiumSold,
      avgLeverage,
      totalPips,
      totalCharges
    };
  }, [closedTrades, filteredTrades.length]);

  const equityData = useMemo(() => {
    let equity = 0;
    let peak = 0;
    return closedTrades
      .slice()
      .sort((a, b) => a.opened.getTime() - b.opened.getTime())
      .map((trade) => {
        equity += trade.pnl ?? 0;
        peak = Math.max(peak, equity);
        return {
          date: format(trade.opened, "dd/MM"),
          equity: Number(equity.toFixed(2)),
          drawdown: Number((equity - peak).toFixed(2))
        };
      });
  }, [closedTrades]);

  const monthlyPnlData = useMemo(() => {
    const map = new Map<string, number>();
    for (const trade of closedTrades) {
      const key = format(trade.opened, "yyyy-MM");
      map.set(key, (map.get(key) ?? 0) + (trade.pnl ?? 0));
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, pnl]) => ({ month, pnl: Number(pnl.toFixed(2)) }));
  }, [closedTrades]);

  const recentJournalRows = useMemo(() => {
    return filteredTrades
      .slice()
      .sort((a, b) => b.opened.getTime() - a.opened.getTime())
      .slice(0, 6)
      .map((trade) => ({
        id: trade.id,
        symbol: trade.symbol,
        openedAt: trade.opened.toISOString(),
        completion: tradeJournalCompletionFromNotes(trade.notes)
      }));
  }, [filteredTrades]);

  const currencyConfig = useMemo(() => {
    if (!filteredTrades.length) return getCurrencyConfig(accountView.toUpperCase());
    const one = filteredTrades[0];
    return getCurrencyConfig(one.accountType.toUpperCase(), one.symbol, one.forexSegment);
  }, [accountView, filteredTrades]);

  const visibleAccountKeys: AccountView[] = marketScope === "FOREX" ? ["all", "forex", "crypto"] : ["all", "stocks", "options", "futures"];

  useEffect(() => {
    if (!visibleAccountKeys.includes(accountView)) setAccountView("all");
  }, [accountView, visibleAccountKeys]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
          {Array.from({ length: 6 }, (_, idx) => (
            <Skeleton key={idx} className="h-28 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (!trades.length) {
    return <EmptyState title="Dashboard Is Waiting For Data" description="Add your first trades to unlock account-wise KPIs and analytics." />;
  }

  const accountSpecificCards: Array<{ label: string; value: string }> =
    accountView === "stocks"
      ? [
          { label: "Net P&L", value: formatCompactCurrency(kpis.netPnl, currencyConfig) },
          { label: "Win Rate", value: `${kpis.winRate.toFixed(1)}%` },
          { label: "Total Charges", value: currencyConfig.format(kpis.totalCharges) }
        ]
      : accountView === "options"
        ? [
            { label: "Win Rate", value: `${kpis.winRate.toFixed(1)}%` },
            { label: "Trades", value: String(kpis.totalTrades) }
          ]
        : accountView === "futures"
          ? [
              { label: "Net P&L", value: formatCompactCurrency(kpis.netPnl, currencyConfig) },
              { label: "Win Rate", value: `${kpis.winRate.toFixed(1)}%` },
              { label: "Total Lots", value: `${kpis.totalLots.toFixed(2)}` },
              { label: "Avg P&L / Lot", value: currencyConfig.format(kpis.avgPnlPerLot) }
            ]
          : accountView === "crypto"
            ? [
                { label: "Net P&L", value: currencyConfig.format(kpis.netPnl) },
                { label: "Approx INR", value: new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(kpis.netPnl * settings.usdInrRate) },
                { label: "Win Rate", value: `${kpis.winRate.toFixed(1)}%` },
                { label: "Avg Leverage", value: `${kpis.avgLeverage.toFixed(2)}x` }
              ]
            : accountView === "forex"
              ? [
                  { label: "Net P&L", value: formatCompactCurrency(kpis.netPnl, currencyConfig) },
                  { label: "Win Rate", value: `${kpis.winRate.toFixed(1)}%` },
                  { label: "Total Pips", value: `${kpis.totalPips.toFixed(2)}` }
                ]
              : [
                  { label: "Net P&L", value: formatCompactCurrency(kpis.netPnl, currencyConfig) },
                  { label: "Win Rate", value: `${kpis.winRate.toFixed(1)}%` },
                  { label: "Trades", value: String(kpis.totalTrades) }
                ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <h1 className="text-3xl font-bold tracking-tight">Trading Dashboard</h1>
        <div className="flex flex-wrap items-center gap-2">
          <RangeButton label="This Week" active={preset === "week"} onClick={() => setPreset("week")} />
          <RangeButton label="This Month" active={preset === "month"} onClick={() => setPreset("month")} />
          <RangeButton label="This Year" active={preset === "year"} onClick={() => setPreset("year")} />
          <RangeButton label="All Time" active={preset === "all"} onClick={() => setPreset("all")} />
          <RangeButton label="Custom" active={preset === "custom"} onClick={() => setPreset("custom")} />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {visibleAccountKeys.map((key) => (
          <button
            key={key}
            type="button"
            className={["rounded-full border px-3 py-1 text-sm", accountView === key ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"].join(" ")}
            onClick={() => setAccountView(key)}
          >
            {key.toUpperCase()}
          </button>
        ))}
      </div>

      {preset === "custom" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">From</label>
            <input className="h-10 w-full rounded-md border bg-background px-3 text-sm" type="date" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">To</label>
            <input className="h-10 w-full rounded-md border bg-background px-3 text-sm" type="date" value={customTo} onChange={(event) => setCustomTo(event.target.value)} />
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {accountSpecificCards.map((item) => (
          <KpiCard key={item.label} label={item.label} value={item.value} />
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Equity Curve" subtitle="Cumulative P&L with drawdown shading">
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={equityData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" minTickGap={24} />
                <YAxis />
                <Tooltip content={<CustomTooltip labelFormatter={(label) => `Date: ${String(label)}`} />} />
                <Line type="monotone" dataKey="drawdown" stroke="rgba(220, 38, 38, 0.50)" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="equity" stroke="hsl(var(--primary))" strokeWidth={3} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title="Monthly P&L" subtitle="Green profits, red losses by month">
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyPnlData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="pnl" radius={[6, 6, 0, 0]}>
                  {monthlyPnlData.map((entry) => (
                    <Cell key={entry.month} fill={entry.pnl >= 0 ? "#16a34a" : "#dc2626"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <ChartCard title="Journal Completeness" subtitle="Three dots per trade: Pre / During / After">
        <div className="space-y-2">
          {recentJournalRows.map((row) => (
            <div key={row.id} className="flex items-center justify-between rounded-lg border bg-muted/20 px-3 py-2 text-sm">
              <div>
                <span className="font-semibold">{row.symbol}</span>
                <span className="ml-2 text-xs text-muted-foreground">{new Date(row.openedAt).toLocaleDateString()}</span>
              </div>
              <JournalDots completion={row.completion} />
            </div>
          ))}
        </div>
      </ChartCard>
    </div>
  );
}

function RangeButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={["rounded-full border px-3 py-1 text-sm", active ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"].join(" ")}>
      {label}
    </button>
  );
}

function KpiCard({ label, value, valueClassName }: { label: string; value: string | number; valueClassName?: string }) {
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-sm">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={["mt-1 text-xl font-black", valueClassName ?? "text-foreground"].join(" ")}>{value}</p>
    </div>
  );
}

function ChartCard({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-sm">
      <h3 className="text-lg font-bold">{title}</h3>
      <p className="text-xs text-muted-foreground">{subtitle}</p>
      <div className="mt-3">{children}</div>
    </div>
  );
}

function CustomTooltip({ active, payload, label, labelFormatter }: { active?: boolean; payload?: Array<{ dataKey?: string; value?: number | string }>; label?: string | number; labelFormatter?: (label: string | number | undefined) => string }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border bg-card p-2 text-xs shadow">
      <p className="font-semibold">{labelFormatter ? labelFormatter(label) : label}</p>
      <div className="mt-1 space-y-1">
        {payload.map((entry, index) => (
          <div key={`${String(entry.dataKey)}-${index}`} className="flex justify-between gap-2">
            <span>{entry.dataKey}</span>
            <span>{entry.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function JournalDots({
  completion
}: {
  completion: { pre: JournalCompletionState; during: JournalCompletionState; after: JournalCompletionState };
}) {
  const items = [completion.pre, completion.during, completion.after];
  return (
    <span className="inline-flex items-center gap-1">
      {items.map((state, idx) => (
        <span
          key={idx}
          className={[
            "h-2.5 w-2.5 rounded-full",
            state === "complete" ? "bg-emerald-500" : state === "partial" ? "bg-amber-500" : "bg-slate-300"
          ].join(" ")}
        />
      ))}
    </span>
  );
}
