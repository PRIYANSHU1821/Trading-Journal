import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import {
  addDays,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
  addMonths
} from "date-fns";
import { ChevronLeft, ChevronRight, Save } from "lucide-react";
import { useTradesStore } from "@/store/useTradesStore";
import { getCurrencyConfig } from "@/config/currency";
import type { MarketScope } from "@/lib/marketScope";
import type { Trade } from "@shared/trade";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";

type MarketCondition = "Trending" | "Ranging" | "Choppy" | "Volatile";

function parseDailyNote(content: string): string {
  const dailyNoteMatch = content.match(/## Daily Note\n([\s\S]*?)(?=\n## |$)/i);
  if (dailyNoteMatch?.[1]) return dailyNoteMatch[1].trim();
  return content.trim();
}

function buildDailyNoteContent(dailyNote: string): string {
  return [
    "## Daily Note",
    dailyNote.trim() || "-"
  ].join("\n");
}

function moodEmoji(value: number | null | undefined) {
  if (value == null) return null;
  return ["😫", "😕", "😐", "🙂", "😄"][Math.max(1, Math.min(5, value)) - 1];
}

export function DailyJournalPage({ tradesOverride, marketScope }: { tradesOverride?: Trade[]; marketScope: MarketScope }) {
  const storeTrades = useTradesStore((s) => s.trades);
  const trades = tradesOverride ?? storeTrades;
  const { showToast } = useToast();
  const marketCurrency = marketScope === "INDIAN" ? getCurrencyConfig("STOCKS") : getCurrencyConfig("FOREX");

  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [notes, setNotes] = useState<Array<{ id: number; date: string; content: string; marketConditions: string | null; mood: number | null }>>([]);

  const [dailyNote, setDailyNote] = useState("");
  const [marketCondition, setMarketCondition] = useState<MarketCondition>("Trending");
  const [mood, setMood] = useState(3);
  const [previewMode, setPreviewMode] = useState(false);

  const dailyRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    void (async () => {
      const records = await window.tradelog.listDailyNotes();
      setNotes(records);
    })();
  }, []);

  const selectedDateKey = format(selectedDate, "yyyy-MM-dd");

  useEffect(() => {
    const note = notes.find((item) => item.date === selectedDateKey);
    setDailyNote(parseDailyNote(note?.content ?? ""));
    setMarketCondition((note?.marketConditions as MarketCondition | null) ?? "Trending");
    setMood(note?.mood ?? 3);
  }, [notes, selectedDateKey]);

  const tradesByDay = useMemo(() => {
    const map = new Map<string, { pnl: number; count: number; trades: typeof trades }>();
    for (const trade of trades) {
      const day = format(parseISO(trade.openedAt), "yyyy-MM-dd");
      const pnl = trade.exitPrice
        ? trade.side === "long"
          ? (trade.exitPrice - trade.entryPrice) * trade.quantity
          : (trade.entryPrice - trade.exitPrice) * trade.quantity
        : 0;
      const current = map.get(day) ?? { pnl: 0, count: 0, trades: [] };
      current.pnl += pnl;
      current.count += 1;
      current.trades = [...current.trades, trade];
      map.set(day, current);
    }
    return map;
  }, [trades]);

  const calendarDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(currentMonth), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(currentMonth), { weekStartsOn: 1 });

    const days: Date[] = [];
    for (let day = start; day <= end; day = addDays(day, 1)) {
      days.push(day);
    }
    return days;
  }, [currentMonth]);

  const selectedTrades = tradesByDay.get(selectedDateKey)?.trades ?? [];

  async function saveDailyJournal() {
    const content = buildDailyNoteContent(dailyNote);
    const existing = notes.find((item) => item.date === selectedDateKey);

    if (existing) {
      const updated = await window.tradelog.updateDailyNote(existing.id, {
        content,
        marketConditions: marketCondition,
        mood
      });
      if (updated) {
        setNotes((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      }
      showToast({ title: "Journal saved", type: "success" });
      return;
    }

    const created = await window.tradelog.createDailyNote({
      date: selectedDateKey,
      content,
      marketConditions: marketCondition,
      mood
    });
    setNotes((prev) => [created, ...prev]);
    showToast({ title: "Journal saved", type: "success" });
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border bg-gradient-to-r from-slate-900 via-teal-900 to-cyan-900 p-5 text-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-black tracking-tight">Daily Journal</h1>
            <p className="mt-1 text-sm text-white/80">Single-note journal flow with mood and market context for each trading day.</p>
          </div>
          <Button className="border border-white/30 bg-white/10 text-white hover:bg-white/20" onClick={() => void saveDailyJournal()}>
          <Save className="mr-1 h-4 w-4" />
          Save Day
          </Button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
        <section className="rounded-2xl border bg-card p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <Button variant="outline" size="sm" onClick={() => setCurrentMonth((prev) => subMonths(prev, 1))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <h2 className="text-lg font-bold">{format(currentMonth, "MMMM yyyy")}</h2>
            <Button variant="outline" size="sm" onClick={() => setCurrentMonth((prev) => addMonths(prev, 1))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-muted-foreground">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          <div className="mt-2 grid grid-cols-7 gap-1">
            {calendarDays.map((day) => {
              const key = format(day, "yyyy-MM-dd");
              const stat = tradesByDay.get(key);
              const note = notes.find((item) => item.date === key);
              const selected = isSameDay(day, selectedDate);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedDate(day)}
                  className={[
                    "min-h-[72px] rounded-md border p-1 text-left text-[11px] transition",
                    isSameMonth(day, currentMonth) ? "bg-card" : "bg-muted/30 text-muted-foreground",
                    selected ? "border-primary ring-2 ring-primary/30" : "hover:bg-muted/40"
                  ].join(" ")}
                >
                  <p className="font-semibold">{format(day, "d")}</p>
                  <p className={[(stat?.pnl ?? 0) >= 0 ? "text-emerald-700" : "text-red-700", "font-semibold"].join(" ")}>
                    {stat ? marketCurrency.format(stat.pnl) : "-"}
                  </p>
                  <p className="text-muted-foreground">{stat?.count ?? 0} trades</p>
                  {note?.mood != null ? <p>{moodEmoji(note.mood)}</p> : null}
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border bg-card p-4 shadow-sm md:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">{format(selectedDate, "EEEE, MMM d yyyy")}</h2>
            <div className="flex items-center gap-2 text-sm">
              <label className="text-muted-foreground">Market</label>
              <select
                className="h-9 rounded-md border bg-background px-3 text-sm"
                value={marketCondition}
                onChange={(e) => setMarketCondition(e.target.value as MarketCondition)}
              >
                <option>Trending</option>
                <option>Ranging</option>
                <option>Choppy</option>
                <option>Volatile</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-semibold">Mood: {moodEmoji(mood)} ({mood}/5)</label>
            <input
              type="range"
              min={1}
              max={5}
              value={mood}
              onChange={(e) => setMood(Number(e.target.value))}
              className="w-full accent-primary"
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border bg-muted/20 px-3 py-2">
            <p className="text-sm font-semibold">Daily Note Editor</p>
            <Button variant="outline" size="sm" onClick={() => setPreviewMode((prev) => !prev)}>
              {previewMode ? "Edit" : "Preview"}
            </Button>
          </div>

          {previewMode ? (
            <div className="prose prose-sm max-w-none rounded-lg border bg-muted/20 p-3">
              <ReactMarkdown>{buildDailyNoteContent(dailyNote)}</ReactMarkdown>
            </div>
          ) : (
            <SectionEditor title="Daily Note" value={dailyNote} onChange={setDailyNote} textareaRef={dailyRef} rows={12} />
          )}

          <div className="rounded-lg border bg-muted/20 p-3">
            <h3 className="mb-2 font-semibold">Linked Trades ({selectedTrades.length})</h3>
            {selectedTrades.length === 0 ? (
              <EmptyState title="No Trades On This Day" description="When you add trades for this date, they will be linked here automatically." />
            ) : null}
            <div className="space-y-2">
              {selectedTrades.map((trade) => {
                const pnl = trade.exitPrice
                  ? trade.side === "long"
                    ? (trade.exitPrice - trade.entryPrice) * trade.quantity
                    : (trade.entryPrice - trade.exitPrice) * trade.quantity
                  : 0;
                return (
                  <div key={trade.id} className="flex items-center justify-between rounded-md border bg-card px-3 py-2 text-sm">
                    <div>
                      <p className="font-semibold">
                        {trade.symbol} · {trade.side.toUpperCase()} · Qty {trade.quantity}
                      </p>
                      <p className="text-xs text-muted-foreground">{new Date(trade.openedAt).toLocaleTimeString()}</p>
                    </div>
                    <p className={pnl >= 0 ? "font-bold text-emerald-700" : "font-bold text-red-700"}>{marketCurrency.format(pnl)}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function SectionEditor({
  title,
  value,
  onChange,
  textareaRef,
  rows = 5
}: {
  title: string;
  value: string;
  onChange: React.Dispatch<React.SetStateAction<string>>;
  textareaRef: React.RefObject<HTMLTextAreaElement>;
  rows?: number;
}) {
  return (
    <div>
      <label className="mb-1 block text-sm font-semibold">{title}</label>
      <Textarea ref={textareaRef} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} className="bg-background" />
    </div>
  );
}
