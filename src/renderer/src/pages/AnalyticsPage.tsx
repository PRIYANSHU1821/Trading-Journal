import { useMemo } from "react";
import { format, parseISO } from "date-fns";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useTradesStore } from "@/store/useTradesStore";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { inferIndiaAccountType, parseTradeMeta } from "@/lib/indiaProfile";
import type { MarketScope } from "@/lib/marketScope";
import type { Trade } from "@shared/trade";

export function AnalyticsPage({ tradesOverride, marketScope }: { tradesOverride?: Trade[]; marketScope?: MarketScope }) {
  const storeTrades = useTradesStore((s) => s.trades);
  const trades = tradesOverride ?? storeTrades;
  const loading = useTradesStore((s) => s.loading);

  const closedTrades = useMemo(() => {
    return trades
      .filter((trade) => trade.exitPrice !== null && trade.closedAt)
      .map((trade) => {
        const openedAt = parseISO(trade.openedAt);
        const pnl =
          trade.exitPrice === null
            ? null
            : trade.side === "long"
              ? (trade.exitPrice - trade.entryPrice) * trade.quantity
              : (trade.entryPrice - trade.exitPrice) * trade.quantity;
        const accountType = inferIndiaAccountType("stock", trade.notes);
        const meta = parseTradeMeta("stock", trade.notes);

        return {
          id: trade.id,
          symbol: trade.symbol,
          openedAt,
          closedAt: parseISO(trade.closedAt ?? trade.openedAt),
          pnl: pnl ?? 0,
          accountType,
          meta,
          win: (pnl ?? 0) > 0,
          hour: openedAt.getHours()
        };
      });
  }, [trades]);

  const optionsTrades = useMemo(() => closedTrades.filter((trade) => trade.accountType === "options"), [closedTrades]);
  const futuresTrades = useMemo(() => closedTrades.filter((trade) => trade.accountType === "futures"), [closedTrades]);
  const stocksTrades = useMemo(() => closedTrades.filter((trade) => trade.accountType === "stocks"), [closedTrades]);
  const cryptoTrades = useMemo(() => closedTrades.filter((trade) => trade.accountType === "crypto"), [closedTrades]);
  const forexTrades = useMemo(() => closedTrades.filter((trade) => trade.accountType === "forex"), [closedTrades]);

  const optionsByUnderlying = useMemo(() => {
    const map = new Map<string, number>();
    for (const trade of optionsTrades) {
      const key = trade.meta.segment ?? trade.symbol.split(" ")[0] ?? "Unknown";
      map.set(key, (map.get(key) ?? 0) + trade.pnl);
    }
    return Array.from(map.entries()).map(([name, pnl]) => ({ name, pnl: Number(pnl.toFixed(2)) }));
  }, [optionsTrades]);

  const optionsTimeBands = useMemo(() => {
    const buckets = [
      { band: "9:15-9:30", from: 9, to: 9, pnl: 0 },
      { band: "9:30-11", from: 9, to: 10, pnl: 0 },
      { band: "11-1", from: 11, to: 12, pnl: 0 },
      { band: "1-3", from: 13, to: 14, pnl: 0 },
      { band: "3-3:30", from: 15, to: 15, pnl: 0 }
    ];

    for (const trade of optionsTrades) {
      const bucket = buckets.find((item) => trade.hour >= item.from && trade.hour <= item.to);
      if (bucket) bucket.pnl += trade.pnl;
    }

    return buckets.map((item) => ({ ...item, pnl: Number(item.pnl.toFixed(2)) }));
  }, [optionsTrades]);

  const futuresBySegment = useMemo(() => {
    const map = new Map<string, number>();
    for (const trade of futuresTrades) {
      const key = trade.meta.segment ?? "Unknown";
      map.set(key, (map.get(key) ?? 0) + trade.pnl);
    }
    return Array.from(map.entries()).map(([name, pnl]) => ({ name, pnl: Number(pnl.toFixed(2)) }));
  }, [futuresTrades]);

  const futuresByCommodity = useMemo(() => {
    const map = new Map<string, number>();
    for (const trade of futuresTrades) {
      const symbol = trade.symbol.toUpperCase();
      if (!["GOLD", "GOLDM", "GOLDPETAL", "SILVER", "CRUDEOIL"].some((item) => symbol.includes(item))) continue;
      const key = symbol.includes("CRUDEOIL") ? "CRUDEOIL" : symbol.includes("SILVER") ? "SILVER" : "GOLD";
      map.set(key, (map.get(key) ?? 0) + trade.pnl);
    }
    return Array.from(map.entries()).map(([name, pnl]) => ({ name, pnl: Number(pnl.toFixed(2)) }));
  }, [futuresTrades]);

  const stocksIntradayVsDelivery = useMemo(() => {
    const map = new Map<string, number>();
    for (const trade of stocksTrades) {
      const segment = trade.meta.segment ?? "Unknown";
      map.set(segment, (map.get(segment) ?? 0) + trade.pnl);
    }
    return Array.from(map.entries()).map(([name, pnl]) => ({ name, pnl: Number(pnl.toFixed(2)) }));
  }, [stocksTrades]);

  const cryptoSpotVsFutures = useMemo(() => {
    const map = new Map<string, number>();
    for (const trade of cryptoTrades) {
      const type = trade.meta.optionTradeType ?? trade.meta.strategy ?? "Spot";
      const normalized = String(type).toLowerCase().includes("future") ? "Futures" : "Spot";
      map.set(normalized, (map.get(normalized) ?? 0) + trade.pnl);
    }
    return Array.from(map.entries()).map(([name, pnl]) => ({ name, pnl: Number(pnl.toFixed(2)) }));
  }, [cryptoTrades]);

  const cryptoByLeverage = useMemo(() => {
    const buckets = [
      { range: "1x-3x", pnl: 0 },
      { range: "4x-10x", pnl: 0 },
      { range: "11x-20x", pnl: 0 }
    ];
    for (const trade of cryptoTrades) {
      const leverage = trade.meta.leverage ?? 1;
      const bucket = leverage <= 3 ? buckets[0] : leverage <= 10 ? buckets[1] : buckets[2];
      bucket.pnl += trade.pnl;
    }
    return buckets.map((item) => ({ ...item, pnl: Number(item.pnl.toFixed(2)) }));
  }, [cryptoTrades]);

  const forexBySession = useMemo(() => {
    const map = new Map<string, number>();
    for (const trade of forexTrades) {
      const hour = trade.hour;
      const session = hour < 12 ? "India morning" : hour < 17 ? "Afternoon" : "US session";
      map.set(session, (map.get(session) ?? 0) + trade.pnl);
    }
    return Array.from(map.entries()).map(([name, pnl]) => ({ name, pnl: Number(pnl.toFixed(2)) }));
  }, [forexTrades]);

  const forexByPair = useMemo(() => {
    const map = new Map<string, number>();
    for (const trade of forexTrades) {
      map.set(trade.symbol, (map.get(trade.symbol) ?? 0) + trade.pnl);
    }
    return Array.from(map.entries()).map(([name, pnl]) => ({ name, pnl: Number(pnl.toFixed(2)) }));
  }, [forexTrades]);

  const kpis = useMemo(() => {
    const wins = closedTrades.filter((trade) => trade.pnl > 0);
    const losses = closedTrades.filter((trade) => trade.pnl < 0);
    const netPnl = closedTrades.reduce((acc, trade) => acc + trade.pnl, 0);
    const winRate = closedTrades.length ? (wins.length / closedTrades.length) * 100 : 0;
    const avgPnl = closedTrades.length ? netPnl / closedTrades.length : 0;

    return {
      trades: closedTrades.length,
      netPnl,
      winRate,
      avgPnl
    };
  }, [closedTrades]);

  const equityCurve = useMemo(() => {
    let running = 0;
    return closedTrades
      .slice()
      .sort((a, b) => a.closedAt.getTime() - b.closedAt.getTime())
      .map((trade) => {
        running += trade.pnl;
        return {
          date: format(trade.closedAt, "dd MMM"),
          pnl: Number(trade.pnl.toFixed(2)),
          equity: Number(running.toFixed(2))
        };
      });
  }, [closedTrades]);

  const weekdayPerformance = useMemo(() => {
    const labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const map = new Map<string, number>(labels.map((label) => [label, 0]));
    for (const trade of closedTrades) {
      const day = format(trade.openedAt, "EEE");
      map.set(day, (map.get(day) ?? 0) + trade.pnl);
    }
    return labels.map((name) => ({ name, pnl: Number((map.get(name) ?? 0).toFixed(2)) }));
  }, [closedTrades]);

  const accountMix = useMemo(() => {
    const labels: Array<"stocks" | "options" | "futures" | "crypto" | "forex"> = ["stocks", "options", "futures", "crypto", "forex"];
    const map = new Map<string, number>(labels.map((label) => [label, 0]));
    for (const trade of closedTrades) {
      map.set(trade.accountType, (map.get(trade.accountType) ?? 0) + trade.pnl);
    }
    return labels
      .map((name) => ({ name: name.toUpperCase(), pnl: Number((map.get(name) ?? 0).toFixed(2)) }))
      .filter((item) => item.pnl !== 0);
  }, [closedTrades]);

  const modeLabel = marketScope === "FOREX" ? "Forex Market Mode" : "Indian Market Mode";
  const showIndianBlocks = marketScope !== "FOREX";
  const showForexBlocks = marketScope === "FOREX";

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-56" />
        {Array.from({ length: 4 }, (_, idx) => (
          <Skeleton key={idx} className="h-60 w-full" />
        ))}
      </div>
    );
  }

  if (!closedTrades.length) {
    return <EmptyState title="No Closed Trades Yet" description="Analytics lights up once you have closed positions with entry and exit data." />;
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border bg-gradient-to-r from-slate-900 via-teal-900 to-cyan-900 p-5 text-white shadow-sm">
        <h1 className="text-3xl font-black tracking-tight">Analytics</h1>
        <p className="mt-1 text-sm text-white/80">Advanced performance view for {modeLabel}. Charts are isolated by selected market mode.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard label="Closed Trades" value={String(kpis.trades)} />
          <KpiCard label="Net P&L" value={kpis.netPnl.toFixed(2)} />
          <KpiCard label="Win Rate" value={`${kpis.winRate.toFixed(1)}%`} />
          <KpiCard label="Avg P&L" value={kpis.avgPnl.toFixed(2)} />
        </div>
      </section>

      <Section title="Performance Overview" subtitle="Track equity progression and where your edge appears during the week.">
        <div className="grid gap-4 xl:grid-cols-2">
          <FancyLineChart title="Cumulative Equity Curve" data={equityCurve} lineKey="equity" color="#0ea5e9" />
          <MiniBarChart title="Weekday P&L Distribution" data={weekdayPerformance} />
        </div>
      </Section>

      <Section title="Account Contribution" subtitle="How each account bucket contributes to final P&L.">
        <div className="grid gap-4 xl:grid-cols-1">
          <AreaMixChart title="Account-Wise P&L Mix" data={accountMix} />
        </div>
      </Section>

      {showIndianBlocks ? (
        <>
          <Section title="Options Analytics" subtitle="Focused options performance without CE/PE or buy/sell win-rate noise.">
            <div className="grid gap-4 xl:grid-cols-2">
              <MiniBarChart title="P&L by Underlying" data={optionsByUnderlying} />
              <MiniBarChart title="P&L by Time of Day" data={optionsTimeBands.map((item) => ({ name: item.band, pnl: item.pnl }))} />
            </div>
          </Section>

          <Section title="Futures Analytics" subtitle="Segment-level and commodity-level breakdown for futures trading.">
            <div className="grid gap-4 xl:grid-cols-2">
              <MiniBarChart title="P&L by Instrument Segment" data={futuresBySegment} />
              <MiniBarChart title="P&L by Commodity" data={futuresByCommodity} />
            </div>
          </Section>

          <Section title="Stocks Analytics" subtitle="Delivery and intraday behavior, plus per-day holding outcomes.">
            <div className="grid gap-4 xl:grid-cols-2">
              <MiniBarChart title="Intraday vs Delivery P&L" data={stocksIntradayVsDelivery} />
              <MiniBarChart title="Holding Period Distribution" data={stocksTrades.map((trade) => ({ name: format(trade.openedAt, "dd/MM"), pnl: trade.pnl }))} />
            </div>
          </Section>
        </>
      ) : null}

      {showForexBlocks ? (
        <>
          <Section title="Bitcoin / Crypto Analytics" subtitle="Measure leverage impact and instrument style contribution.">
            <div className="grid gap-4 xl:grid-cols-2">
              <MiniBarChart title="P&L by Leverage Level" data={cryptoByLeverage.map((item) => ({ name: item.range, pnl: item.pnl }))} />
              <MiniBarChart title="Spot vs Futures P&L" data={cryptoSpotVsFutures} />
            </div>
          </Section>

          <Section title="Forex Analytics" subtitle="Session-level and symbol-level P&L diagnostics for forex mode.">
            <div className="grid gap-4 xl:grid-cols-2">
              <MiniBarChart title="P&L by Session" data={forexBySession} />
              <MiniBarChart title="P&L by Pair" data={forexByPair} />
            </div>
          </Section>
        </>
      ) : null}
    </div>
  );
}

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-sm md:p-5">
      <h2 className="text-lg font-bold">{title}</h2>
      {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
      <div className="mt-3">{children}</div>
    </div>
  );
}

function MiniBarChart({ title, data, valueKey = "pnl", suffix = "" }: { title: string; data: Array<{ name: string; [key: string]: string | number }>; valueKey?: string; suffix?: string }) {
  return (
    <div className="rounded-xl border bg-card p-3">
      <p className="mb-2 text-sm font-semibold">{title}</p>
      <div className="h-64 w-full">
        <ResponsiveContainer>
          <BarChart data={data}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" />
            <YAxis />
            <Tooltip formatter={(value) => `${String(value)}${suffix}`} />
            <Bar dataKey={valueKey} radius={[6, 6, 0, 0]}>
              {data.map((entry) => (
                <Cell key={entry.name} fill={Number(entry[valueKey]) >= 0 ? "#0891b2" : "#e11d48"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function FancyLineChart({ title, data, lineKey, color }: { title: string; data: Array<{ date: string; [key: string]: string | number }>; lineKey: string; color: string }) {
  return (
    <div className="rounded-xl border bg-card p-3">
      <p className="mb-2 text-sm font-semibold">{title}</p>
      <div className="h-64 w-full">
        <ResponsiveContainer>
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="date" />
            <YAxis />
            <Tooltip />
            <Line type="monotone" dataKey={lineKey} stroke={color} strokeWidth={3} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function AreaMixChart({ title, data }: { title: string; data: Array<{ name: string; pnl: number }> }) {
  return (
    <div className="rounded-xl border bg-card p-3">
      <p className="mb-2 text-sm font-semibold">{title}</p>
      <div className="h-64 w-full">
        <ResponsiveContainer>
          <AreaChart data={data}>
            <defs>
              <linearGradient id="mix" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#14b8a6" stopOpacity={0.8} />
                <stop offset="95%" stopColor="#14b8a6" stopOpacity={0.1} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" />
            <YAxis />
            <Tooltip />
            <Legend />
            <Area type="monotone" dataKey="pnl" stroke="#0f766e" fill="url(#mix)" strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/20 bg-white/10 p-3 backdrop-blur">
      <p className="text-xs font-semibold uppercase tracking-wide text-white/75">{label}</p>
      <p className="mt-1 text-2xl font-black">{value}</p>
    </div>
  );
}
