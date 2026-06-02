import { useEffect, useState } from "react";
import { Activity, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TradeEntryForm } from "@/components/trades/TradeEntryForm";
import { TradesDataTable } from "@/components/trades/TradesDataTable";
import { TradeJournalDialog } from "@/components/trades/TradeJournalDialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { APP_EVENT_NEW_TRADE, APP_EVENT_OPEN_RECENT_JOURNAL } from "@/lib/uiEvents";
import type { MarketScope } from "@/lib/marketScope";
import { useTradesStore } from "@/store/useTradesStore";
import type { Trade } from "@shared/trade";

export function TradesPage({ tradesOverride, marketScope }: { tradesOverride?: Trade[]; marketScope: MarketScope }) {
  const storeTrades = useTradesStore((s) => s.trades);
  const trades = tradesOverride ?? storeTrades;
  const addTrade = useTradesStore((s) => s.addTrade);
  const updateTrade = useTradesStore((s) => s.updateTrade);
  const deleteTrades = useTradesStore((s) => s.deleteTrades);
  const loading = useTradesStore((s) => s.loading);
  const [newTradeOpen, setNewTradeOpen] = useState(false);
  const [newTradeSession, setNewTradeSession] = useState(0);
  const [journalTradeId, setJournalTradeId] = useState<number | null>(null);
  const { showToast } = useToast();

  const closedTrades = trades.filter((trade) => trade.exitPrice !== null);
  const openTrades = trades.length - closedTrades.length;
  const winningClosedTrades = closedTrades.filter((trade) => {
    const pnl =
      trade.side === "long"
        ? (trade.exitPrice! - trade.entryPrice) * trade.quantity
        : (trade.entryPrice - trade.exitPrice!) * trade.quantity;
    return pnl > 0;
  }).length;
  const winRate = closedTrades.length ? (winningClosedTrades / closedTrades.length) * 100 : 0;

  useEffect(() => {
    function onShortcut(event: KeyboardEvent) {
      if (event.ctrlKey && event.key.toLowerCase() === "n") {
        event.preventDefault();
        setJournalTradeId(null);
        setNewTradeSession((prev) => prev + 1);
        setNewTradeOpen(true);
      }
    }

    function onNewTradeEvent() {
      setJournalTradeId(null);
      setNewTradeSession((prev) => prev + 1);
      setNewTradeOpen(true);
    }

    function onOpenRecentJournal() {
      const sorted = [...trades].sort((a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime());
      if (!sorted.length) {
        showToast({ title: "No trades found to journal", type: "error" });
        return;
      }
      setJournalTradeId(sorted[0].id);
    }

    window.addEventListener("keydown", onShortcut);
    window.addEventListener(APP_EVENT_NEW_TRADE, onNewTradeEvent);
    window.addEventListener(APP_EVENT_OPEN_RECENT_JOURNAL, onOpenRecentJournal);
    return () => {
      window.removeEventListener("keydown", onShortcut);
      window.removeEventListener(APP_EVENT_NEW_TRADE, onNewTradeEvent);
      window.removeEventListener(APP_EVENT_OPEN_RECENT_JOURNAL, onOpenRecentJournal);
    };
  }, [showToast, trades]);

  async function handleCreateTrade(payload: {
    symbol: string;
    side: "long" | "short";
    quantity: number;
    entryPrice: number;
    exitPrice?: number | null;
    openedAt: string;
    closedAt?: string | null;
    notes?: string;
  }) {
    try {
      await addTrade(payload);
      showToast({ title: "Trade saved", type: "success" });
    } catch (error) {
      showToast({ title: `Failed to save trade: ${String(error)}`, type: "error" });
      throw error;
    }
  }

  const journalTrade = journalTradeId === null ? null : trades.find((trade) => trade.id === journalTradeId) ?? null;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border bg-card p-4 shadow-sm md:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Trades</h1>
            <p className="mt-1 text-sm text-muted-foreground">Manage, review, and journal all executions in one desktop workflow.</p>
          </div>
          <Button
            className="h-10 px-4"
            onClick={() => {
              setJournalTradeId(null);
              setNewTradeSession((prev) => prev + 1);
              setNewTradeOpen(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" />
            New Trade (Ctrl+N)
          </Button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryCard label="Total Trades" value={String(trades.length)} />
          <SummaryCard label="Open Positions" value={String(openTrades)} />
          <SummaryCard label="Closed Trades" value={String(closedTrades.length)} />
          <SummaryCard label="Win Rate" value={`${winRate.toFixed(1)}%`} />
        </div>
      </section>

      <div className="rounded-2xl border bg-card/40 p-2">
        <div className="flex items-center gap-2 px-2 py-1 text-sm text-muted-foreground">
          <Activity className="h-4 w-4" />
          Trade book and journal workspace
        </div>
      </div>

      <Dialog
        open={newTradeOpen}
        onOpenChange={setNewTradeOpen}
        title="New Trade Entry"
        description="Capture execution details, setup context, and attachments in one structured flow."
      >
        <TradeEntryForm
          key={`new-trade-${newTradeSession}`}
          marketScope={marketScope}
          onCreateTrade={handleCreateTrade}
          onClose={() => setNewTradeOpen(false)}
        />
      </Dialog>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <TradesDataTable
          trades={trades}
          onOpenJournal={(trade) => setJournalTradeId(trade.id)}
          onDeleteMany={async (ids) => {
            try {
              await deleteTrades(ids);
              showToast({ title: `${ids.length} trade(s) deleted`, type: "success" });
            } catch (error) {
              showToast({ title: `Delete failed: ${String(error)}`, type: "error" });
            }
          }}
          onCreateTrade={async (payload) => {
            try {
              await addTrade(payload);
              showToast({ title: "Trade duplicated", type: "success" });
            } catch (error) {
              showToast({ title: `Duplicate failed: ${String(error)}`, type: "error" });
            }
          }}
          onUpdateTrade={async (payload) => {
            try {
              await updateTrade(payload);
              showToast({ title: "Trade updated", type: "success" });
            } catch (error) {
              showToast({ title: `Update failed: ${String(error)}`, type: "error" });
            }
          }}
        />
      )}

      <TradeJournalDialog
        trade={journalTrade}
        open={journalTrade !== null}
        onOpenChange={(next) => {
          if (!next) setJournalTradeId(null);
        }}
        onSaveTrade={async (payload) => {
          await updateTrade(payload);
        }}
        onSavePlaybookRule={async (ruleText) => {
          await window.tradelog.createPlaybook({
            name: `Rule - ${new Date().toISOString().slice(0, 10)}`,
            description: "Saved from After Trade Review key lesson.",
            rules: {
              entryRules: "",
              exitRules: "",
              riskManagementNotes: ruleText,
              tags: ["journal-rule"]
            }
          });
        }}
      />
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-background p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-black leading-none">{value}</p>
    </div>
  );
}
