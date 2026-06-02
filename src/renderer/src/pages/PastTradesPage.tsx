import { useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { Camera, ChevronLeft, ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { useTradesStore } from "@/store/useTradesStore";
import { inferIndiaAccountType } from "@/lib/indiaProfile";
import { TIMEFRAME_CONFIGS, getTimeframeConfigKey } from "@/config/timeframes";
import { getCurrencyConfig } from "@/config/currency";
import { parseJournalFromNotes } from "@/lib/tradeJournal";
import type { MarketScope } from "@/lib/marketScope";
import type { Trade } from "@shared/trade";

interface TradeWithShots {
  trade: Trade;
  accountType: string;
  pnl: number;
  screenshots: Array<{ tf: string; src: string }>;
}

function normalizeTimeframeOrder(accountType: string, symbol: string) {
  const key = getTimeframeConfigKey(accountType.toUpperCase(), symbol);
  const config = TIMEFRAME_CONFIGS[key];
  const base = config.layout === "two-row" ? [...(config.row1 ?? []), ...(config.row2 ?? []), ...config.zones] : [...config.zones];
  return Array.from(new Set(base));
}

export function PastTradesPage({ tradesOverride, marketScope }: { tradesOverride?: Trade[]; marketScope: MarketScope }) {
  const storeTrades = useTradesStore((s) => s.trades);
  const loading = useTradesStore((s) => s.loading);
  const trades = tradesOverride ?? storeTrades;
  const [lightbox, setLightbox] = useState<{ tradeId: number; index: number } | null>(null);

  const tradesWithScreenshots = useMemo<TradeWithShots[]>(() => {
    return trades
      .map((trade) => {
        const accountType = inferIndiaAccountType("stock", trade.notes);
        const journal = parseJournalFromNotes(trade.notes);
        const order = normalizeTimeframeOrder(accountType, trade.symbol);
        const screenshots = order
          .map((tf) => ({ tf, src: journal.pre.screenshots[tf] ?? "" }))
          .filter((item) => item.src.trim().length > 0)
          .filter((item) => item.src.startsWith("data:image/") || item.src.startsWith("http") || item.src.startsWith("file:"));

        const pnl =
          trade.exitPrice === null
            ? 0
            : trade.side === "long"
              ? (trade.exitPrice - trade.entryPrice) * trade.quantity
              : (trade.entryPrice - trade.exitPrice) * trade.quantity;

        return {
          trade,
          accountType,
          pnl,
          screenshots
        };
      })
      .filter((item) => item.screenshots.length > 0)
      .sort((a, b) => new Date(b.trade.openedAt).getTime() - new Date(a.trade.openedAt).getTime());
  }, [trades]);

  const activeTrade = lightbox ? tradesWithScreenshots.find((item) => item.trade.id === lightbox.tradeId) ?? null : null;
  const activeImage = activeTrade && lightbox ? activeTrade.screenshots[lightbox.index] ?? null : null;

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 xl:grid-cols-2">
          {Array.from({ length: 4 }, (_, idx) => (
            <Skeleton key={idx} className="h-72 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (!tradesWithScreenshots.length) {
    return (
      <EmptyState
        title="No Uploaded Trade Screenshots"
        description="Upload chart screenshots in trade journal, then they will appear here in a visual past-trades gallery."
      />
    );
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border bg-gradient-to-r from-slate-900 via-cyan-900 to-teal-900 p-5 text-white shadow-sm">
        <h1 className="text-3xl font-black tracking-tight">Past Trades</h1>
        <p className="mt-1 text-sm text-white/80">
          Screenshot gallery view for {marketScope === "INDIAN" ? "Indian" : "Forex"} market trades.
        </p>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        {tradesWithScreenshots.map((item) => {
          const currency = getCurrencyConfig(item.accountType.toUpperCase(), item.trade.symbol);
          const cover = item.screenshots[0];
          return (
            <article key={item.trade.id} className="rounded-2xl border bg-card p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-lg font-bold">{item.trade.symbol}</p>
                  <p className="text-xs text-muted-foreground">{format(parseISO(item.trade.openedAt), "dd MMM yyyy, hh:mm a")}</p>
                </div>
                <div className="text-right">
                  <Badge variant="outline">{item.accountType.toUpperCase()}</Badge>
                  <p className={[
                    "mt-1 text-sm font-bold",
                    item.pnl > 0 ? "text-emerald-700" : item.pnl < 0 ? "text-red-700" : "text-muted-foreground"
                  ].join(" ")}>
                    {currency.format(item.pnl)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                className="group relative block w-full overflow-hidden rounded-xl border"
                onClick={() => setLightbox({ tradeId: item.trade.id, index: 0 })}
              >
                <img src={cover.src} alt={`${item.trade.symbol} ${cover.tf}`} className="h-64 w-full object-contain bg-black/5 transition duration-200 group-hover:scale-[1.01]" />
                <span className="absolute left-2 top-2 rounded bg-black/70 px-2 py-1 text-xs text-white">{cover.tf}</span>
                <span className="absolute right-2 top-2 rounded bg-black/70 px-2 py-1 text-xs text-white inline-flex items-center gap-1">
                  <Camera className="h-3 w-3" /> {item.screenshots.length}
                </span>
              </button>

              <div className="mt-3 grid grid-cols-4 gap-2">
                {item.screenshots.slice(0, 8).map((shot, idx) => (
                  <button
                    key={`${item.trade.id}-${shot.tf}-${idx}`}
                    type="button"
                    onClick={() => setLightbox({ tradeId: item.trade.id, index: idx })}
                    className="relative overflow-hidden rounded-lg border"
                  >
                    <img src={shot.src} alt={`${item.trade.symbol} ${shot.tf}`} className="h-20 w-full object-contain bg-black/5" />
                    <span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-[10px] text-white">{shot.tf}</span>
                  </button>
                ))}
              </div>
            </article>
          );
        })}
      </section>

      {activeTrade && activeImage ? (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/80 p-4" onClick={() => setLightbox(null)}>
          <div className="w-full max-w-6xl rounded-2xl border bg-card p-3" onClick={(event) => event.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold">{activeTrade.trade.symbol} · {activeImage.tf}</p>
              <button type="button" className="rounded-md border px-3 py-1 text-sm hover:bg-muted" onClick={() => setLightbox(null)}>Close</button>
            </div>
            <div className="relative overflow-hidden rounded-xl border bg-black">
              <img src={activeImage.src} alt={`${activeTrade.trade.symbol} ${activeImage.tf}`} className="max-h-[75vh] w-full object-contain" />
              {lightbox && lightbox.index > 0 ? (
                <button
                  type="button"
                  className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/70 p-2 text-white"
                  onClick={() => setLightbox({ tradeId: lightbox.tradeId, index: Math.max(0, lightbox.index - 1) })}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              ) : null}
              {lightbox && lightbox.index < activeTrade.screenshots.length - 1 ? (
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/70 p-2 text-white"
                  onClick={() => setLightbox({ tradeId: lightbox.tradeId, index: Math.min(activeTrade.screenshots.length - 1, lightbox.index + 1) })}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
