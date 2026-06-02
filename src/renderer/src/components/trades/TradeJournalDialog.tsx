import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, Circle, Loader2, Save, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { getCurrencyConfig } from "@/config/currency";
import { TIMEFRAME_CONFIGS, getTimeframeConfigKey } from "@/config/timeframes";
import { parseTaggedValue, inferIndiaAccountType } from "@/lib/indiaProfile";
import { loadSettings } from "@/lib/appSettings";
import { type ForexSegment, inferForexSegmentFromSymbol, inferMarketType, marketBadgeLabel } from "@/lib/market";
import type { Trade, UpdateTradeInput } from "@shared/trade";
import {
  type JournalCompletionState,
  type JournalTabKey,
  type PreTradeOutcome,
  type TradeJournalData,
  ensureJournalScreenshotKeys,
  firstIncompleteJournalTab,
  isTradeClosed,
  journalTabCompletion,
  parseJournalFromNotes,
  upsertJournalInNotes
} from "@/lib/tradeJournal";

interface TradeJournalDialogProps {
  trade: Trade | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaveTrade: (payload: UpdateTradeInput) => Promise<void>;
  onSavePlaybookRule: (ruleText: string) => Promise<void>;
}

type MindsetCategory = "positive" | "negative" | "neutral";

interface MindsetItem {
  key: string;
  label: string;
  category: MindsetCategory;
}

const PRE_OUTCOMES: Array<{ key: PreTradeOutcome; title: string; tone: "win" | "loss" | "neutral" }> = [
  { key: "win_full_target", title: "WIN - Full target hit", tone: "win" },
  { key: "win_partial_trailing", title: "WIN - Partial / Trailing exit", tone: "win" },
  { key: "loss_sl_hit", title: "LOSS - SL hit", tone: "loss" },
  { key: "loss_closed_early", title: "LOSS - Closed early", tone: "loss" },
  { key: "breakeven", title: "BREAKEVEN", tone: "neutral" }
];

const MINDSET_ITEMS: MindsetItem[] = [
  { key: "followed-plan", label: "I followed my plan exactly", category: "positive" },
  { key: "patient-setup", label: "I was patient and waited for the setup", category: "positive" },
  { key: "let-breathe", label: "I let the trade breathe without interfering", category: "positive" },
  { key: "be-on-time", label: "I moved SL to breakeven at the right time", category: "positive" },
  { key: "calm-against", label: "I stayed calm when price moved against me", category: "positive" },
  { key: "focused", label: "I was focused and not distracted", category: "positive" },
  { key: "anxious", label: "I felt anxious watching every candle", category: "negative" },
  { key: "moved-sl-loss", label: "I moved my SL further to avoid getting stopped out", category: "negative" },
  { key: "exited-fear", label: "I exited early out of fear", category: "negative" },
  { key: "held-greed", label: "I held too long out of greed", category: "negative" },
  { key: "averaged-down", label: "I averaged down into a losing trade", category: "negative" },
  { key: "distracted", label: "I was distracted (phone / social media / noise)", category: "negative" },
  { key: "fomo", label: "I traded out of FOMO", category: "negative" },
  { key: "revenge", label: "I revenge traded after a previous loss", category: "negative" },
  { key: "overtraded", label: "I overtraded - took too many positions", category: "negative" },
  { key: "ignored-plan", label: "I ignored my original plan mid-trade", category: "negative" },
  { key: "influenced", label: "I was influenced by someone else's call/tip", category: "negative" },
  { key: "choppy", label: "Price action was choppy and hard to read", category: "neutral" },
  { key: "news-impact", label: "News/event impacted the trade unexpectedly", category: "neutral" },
  { key: "trend-favor", label: "Market was trending strongly in my direction", category: "neutral" },
  { key: "multi-position", label: "I had to manage multiple positions at once", category: "neutral" }
];

const MISTAKE_OPTIONS = [
  "Entered too early",
  "Entered too late",
  "Exited too early",
  "Exited too late",
  "SL was too tight",
  "SL was too wide",
  "Target was unrealistic",
  "Poor R:R ratio",
  "Ignored market trend",
  "Traded against trend",
  "Traded in low volume",
  "Overtraded the setup",
  "No clear setup",
  "Traded during news",
  "Wrong timeframe",
  "Missed entry signal",
  "Poor position sizing",
  "Didn't wait for confirmation",
  "Moved SL to loss",
  "Didn't follow the plan"
] as const;

const QUALITY_TEXT: Record<number, string> = {
  0: "Rate your execution quality.",
  1: "Terrible - broke all rules",
  2: "Poor - several mistakes",
  3: "Average - followed plan mostly",
  4: "Good - solid execution",
  5: "Perfect - followed plan exactly, no regrets"
};

function completionIcon(state: JournalCompletionState) {
  if (state === "complete") return <CheckCircle2 className="h-4 w-4 text-emerald-500" />;
  if (state === "partial") return <Circle className="h-4 w-4 text-amber-500" />;
  return <Circle className="h-4 w-4 text-muted-foreground" />;
}

function emotionText(value: number) {
  if (value <= 2) return "Very calm - ideal state";
  if (value <= 4) return "Mostly calm";
  if (value <= 6) return "Somewhat anxious";
  if (value <= 8) return "Quite stressed";
  return "Highly emotional - review this trade carefully";
}

function isImageFilled(dataUrl: string | null): boolean {
  return typeof dataUrl === "string" && dataUrl.length > 0;
}

function normalizeForexSegment(value: string | null, symbol?: string): ForexSegment {
  if (value === "NSE_CURRENCY" || value === "NSE Currency") return "NSE_CURRENCY";
  if (value === "INTERNATIONAL" || value === "International") return "INTERNATIONAL";
  return inferForexSegmentFromSymbol(symbol);
}

export function TradeJournalDialog({ trade, open, onOpenChange, onSaveTrade, onSavePlaybookRule }: TradeJournalDialogProps) {
  const { showToast } = useToast();
  const settings = loadSettings();
  const [activeTab, setActiveTab] = useState<JournalTabKey>("pre");
  const [draft, setDraft] = useState<TradeJournalData | null>(null);
  const [saving, setSaving] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const accountType = useMemo(() => inferIndiaAccountType("stock", trade?.notes ?? null), [trade]);
  const forexSegment = useMemo(() => {
    const tagged = parseTaggedValue(trade?.notes ?? null, "Forex Segment");
    return normalizeForexSegment(tagged, trade?.symbol);
  }, [trade]);
  const marketType = useMemo(() => inferMarketType(accountType, trade?.symbol, forexSegment), [accountType, forexSegment, trade]);

  const timeframeConfigKey = useMemo(() => getTimeframeConfigKey(accountType.toUpperCase(), trade?.symbol), [accountType, trade]);
  const timeframeConfig = TIMEFRAME_CONFIGS[timeframeConfigKey];
  const timeframeZones = timeframeConfig.zones;

  const currencyConfig = useMemo(
    () => getCurrencyConfig(accountType.toUpperCase(), trade?.symbol, forexSegment),
    [accountType, forexSegment, trade]
  );

  const [activeLightboxTf, setActiveLightboxTf] = useState<string>(timeframeZones[0] ?? "5min");
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    if (!open || !trade) return;
    const parsed = parseJournalFromNotes(trade.notes);
    const aligned = ensureJournalScreenshotKeys(parsed, timeframeZones);
    setDraft(aligned);
    setActiveTab(firstIncompleteJournalTab(aligned));
    setActiveLightboxTf(timeframeZones[0] ?? "5min");
  }, [open, timeframeZones, trade]);

  useEffect(() => {
    if (!open || !draft || !trade) return;
    const timer = window.setInterval(() => {
      void persistDraft("Draft auto-saved");
    }, 30000);
    return () => window.clearInterval(timer);
  }, [open, draft, trade]);

  useEffect(() => {
    if (!lightboxOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setLightboxOpen(false);
      if (event.key === "ArrowRight") moveLightbox(1);
      if (event.key === "ArrowLeft") moveLightbox(-1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxOpen, activeLightboxTf]);

  const completion = useMemo(() => (draft ? journalTabCompletion(draft) : { pre: "empty", during: "empty", after: "empty" }), [draft]);

  const uploadedScreenshots = useMemo(() => {
    if (!draft) return [] as string[];
    return timeframeZones.filter((tf) => isImageFilled(draft.pre.screenshots[tf]));
  }, [draft, timeframeZones]);

  const lightboxOrder = timeframeZones.filter((tf) => draft?.pre.screenshots[tf]);

  const headerPnl = useMemo(() => {
    if (!trade || trade.exitPrice === null) return null;
    const raw = trade.side === "long" ? (trade.exitPrice - trade.entryPrice) * trade.quantity : (trade.entryPrice - trade.exitPrice) * trade.quantity;
    return Number(raw.toFixed(2));
  }, [trade]);

  const btcInr = useMemo(() => {
    if (!currencyConfig.showInrEquivalent || headerPnl === null) return null;
    return headerPnl * settings.usdInrRate;
  }, [currencyConfig.showInrEquivalent, headerPnl, settings.usdInrRate]);

  const riskReward = useMemo(() => {
    if (!draft) return null;
    const entry = draft.pre.entryPrice;
    const stop = draft.pre.stopLoss;
    const target = draft.pre.target;
    const lot = draft.pre.lotSize;
    if (entry === null || stop === null || target === null || lot === null || lot <= 0) return null;

    const risk = Math.abs(entry - stop) * lot;
    const reward = Math.abs(target - entry) * lot;
    const ratio = risk > 0 ? reward / risk : 0;
    return { risk, reward, ratio };
  }, [draft]);

  const riskBadgeClass = useMemo(() => {
    const ratio = riskReward?.ratio ?? 0;
    if (ratio >= 2) return "border-emerald-300 bg-emerald-50 text-emerald-700";
    if (ratio >= 1) return "border-amber-300 bg-amber-50 text-amber-700";
    return "border-red-300 bg-red-50 text-red-700";
  }, [riskReward]);

  if (!open || !trade || !draft) return null;

  function setDraftField(mutator: (prev: TradeJournalData) => TradeJournalData) {
    setDraft((prev) => (prev ? mutator(prev) : prev));
  }

  function tabButton(key: JournalTabKey, label: string) {
    const active = activeTab === key;
    return (
      <button
        type="button"
        onClick={() => setActiveTab(key)}
        className={[
          "inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm font-semibold transition",
          active ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"
        ].join(" ")}
      >
        {completionIcon(completion[key])}
        {label}
      </button>
    );
  }

  async function persistDraft(successMessage?: string) {
    if (!trade) return;
    setSaving(true);
    try {
      const nextNotes = upsertJournalInNotes(trade.notes, draft);
      await onSaveTrade({
        id: trade.id,
        symbol: trade.symbol,
        side: trade.side,
        quantity: trade.quantity,
        entryPrice: trade.entryPrice,
        exitPrice: trade.exitPrice,
        openedAt: trade.openedAt,
        closedAt: trade.closedAt,
        notes: nextNotes
      });
      if (successMessage) showToast({ title: successMessage, type: "success" });
    } finally {
      setSaving(false);
    }
  }

  function moveLightbox(step: 1 | -1) {
    const order = lightboxOrder;
    if (order.length === 0) return;
    const idx = Math.max(0, order.indexOf(activeLightboxTf));
    const next = (idx + step + order.length) % order.length;
    setActiveLightboxTf(order[next]);
  }

  async function onPickImage(tf: string, file: File | null) {
    if (!file) return;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });

    setDraftField((prev) => ({
      ...prev,
      pre: {
        ...prev.pre,
        screenshots: {
          ...prev.pre.screenshots,
          [tf]: dataUrl
        }
      }
    }));
  }

  function clearImage(tf: string) {
    setDraftField((prev) => ({
      ...prev,
      pre: {
        ...prev.pre,
        screenshots: {
          ...prev.pre.screenshots,
          [tf]: null
        }
      }
    }));
  }

  async function saveLessonToPlaybook() {
    const lesson = draft.after.keyLesson.trim();
    if (!lesson) {
      showToast({ title: "Write a key lesson first", type: "error" });
      return;
    }
    await onSavePlaybookRule(lesson);
    showToast({ title: "Saved as playbook rule", type: "success" });
  }

  function toggleMindset(key: string) {
    setDraftField((prev) => {
      const exists = prev.during.mindsetChecks.includes(key);
      return {
        ...prev,
        during: {
          ...prev.during,
          mindsetChecks: exists ? prev.during.mindsetChecks.filter((item) => item !== key) : [...prev.during.mindsetChecks, key]
        }
      };
    });
  }

  function toggleMistake(item: string) {
    setDraftField((prev) => {
      if (prev.after.noMistakes) {
        return {
          ...prev,
          after: {
            ...prev.after,
            noMistakes: false,
            mistakes: [item]
          }
        };
      }

      const exists = prev.after.mistakes.includes(item);
      return {
        ...prev,
        after: {
          ...prev.after,
          mistakes: exists ? prev.after.mistakes.filter((value) => value !== item) : [...prev.after.mistakes, item]
        }
      };
    });
  }

  function renderStripZone(tf: string, aspectClass: string) {
    const image = draft.pre.screenshots[tf] ?? null;
    return (
      <div key={tf} className="space-y-2 rounded-xl border bg-card p-3 shadow-sm">
        <div className="rounded-md border bg-muted/40 px-3 py-2">
          <p className="text-sm font-bold tracking-wide text-foreground">{tf} Timeframe</p>
          <p className="text-xs text-muted-foreground">Upload chart screenshot for {tf}</p>
        </div>
        <div
          className={["group relative overflow-hidden rounded-xl border border-dashed bg-muted/20", aspectClass].join(" ")}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const file = event.dataTransfer.files?.[0] ?? null;
            void onPickImage(tf, file);
          }}
        >
          {image ? (
            <>
              <img src={image} alt={`${tf} screenshot`} className="h-full w-full object-cover" onClick={() => { setActiveLightboxTf(tf); setLightboxOpen(true); }} />
              <Badge className="absolute left-2 top-2 bg-black/70 text-white">{tf}</Badge>
              <button type="button" className="absolute right-2 top-2 rounded-full bg-black/70 p-1 text-white" onClick={() => clearImage(tf)}>
                <X className="h-3 w-3" />
              </button>
            </>
          ) : (
            <button type="button" className="flex h-full w-full flex-col items-center justify-center gap-1 text-muted-foreground" onClick={() => fileRefs.current[tf]?.click()}>
              <Upload className="h-4 w-4" />
              <span className="text-[11px] font-medium">Upload {tf} screenshot</span>
            </button>
          )}
          <input ref={(node) => { fileRefs.current[tf] = node; }} type="file" accept="image/*" className="hidden" onChange={(event) => void onPickImage(tf, event.target.files?.[0] ?? null)} />
        </div>
        <p className="text-center text-xs text-muted-foreground">
          {image ? `${tf} screenshot uploaded` : `No ${tf} screenshot uploaded yet`}
        </p>
      </div>
    );
  }

  function TabPreTrade() {
    const singleRowAspect = timeframeZones.length >= 6 ? "aspect-[4/3]" : "aspect-video";

    return (
      <div className="space-y-6">
        <section className="rounded-2xl border bg-card/60 p-4">
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Section A: Trade levels</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Entry Price ({currencyConfig.symbol})</Label>
              <Input type="number" value={draft.pre.entryPrice ?? ""} onChange={(e) => setDraftField((prev) => ({ ...prev, pre: { ...prev.pre, entryPrice: e.target.value ? Number(e.target.value) : null } }))} />
            </div>
            <div className="space-y-1">
              <Label>Stop Loss ({currencyConfig.symbol})</Label>
              <Input type="number" value={draft.pre.stopLoss ?? ""} onChange={(e) => setDraftField((prev) => ({ ...prev, pre: { ...prev.pre, stopLoss: e.target.value ? Number(e.target.value) : null } }))} />
            </div>
            <div className="space-y-1">
              <Label>Target ({currencyConfig.symbol})</Label>
              <Input type="number" value={draft.pre.target ?? ""} onChange={(e) => setDraftField((prev) => ({ ...prev, pre: { ...prev.pre, target: e.target.value ? Number(e.target.value) : null } }))} />
            </div>
            <div className="space-y-1">
              <Label>Lot Size</Label>
              <Input type="number" value={draft.pre.lotSize ?? ""} onChange={(e) => setDraftField((prev) => ({ ...prev, pre: { ...prev.pre, lotSize: e.target.value ? Number(e.target.value) : null } }))} />
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <label className="text-sm font-medium">Using trailing SL?</label>
            <input
              type="checkbox"
              checked={draft.pre.usingTrailingSl}
              onChange={(e) => setDraftField((prev) => ({ ...prev, pre: { ...prev.pre, usingTrailingSl: e.target.checked, trailingSl: e.target.checked ? prev.pre.trailingSl : null } }))}
            />
          </div>

          {draft.pre.usingTrailingSl ? (
            <div className="mt-3 max-w-xs space-y-1">
              <Label>Trailing SL ({currencyConfig.symbol})</Label>
              <Input type="number" value={draft.pre.trailingSl ?? ""} onChange={(e) => setDraftField((prev) => ({ ...prev, pre: { ...prev.pre, trailingSl: e.target.value ? Number(e.target.value) : null } }))} />
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-2">
            <Badge variant="outline" className="border-slate-300 bg-slate-50 text-slate-700">Risk: {currencyConfig.format(riskReward?.risk ?? 0)}</Badge>
            <Badge variant="outline" className="border-slate-300 bg-slate-50 text-slate-700">Reward: {currencyConfig.format(riskReward?.reward ?? 0)}</Badge>
            <Badge variant="outline" className={riskBadgeClass}>R:R 1:{(riskReward?.ratio ?? 0).toFixed(2)}</Badge>
            <Badge variant="outline" className="border-slate-300 bg-slate-50 text-slate-700">Risk %: {(riskReward?.ratio ? (100 / Math.max(1, riskReward.ratio * 10)) : 0).toFixed(2)}%</Badge>
          </div>
        </section>

        <section className="rounded-2xl border bg-card/60 p-4">
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Section B: Outcome</h3>
          {!isTradeClosed(trade) ? (
            <p className="mt-2 text-sm text-muted-foreground">Outcome selector appears after the trade is closed.</p>
          ) : (
            <div className="mt-3 grid gap-2">
              {PRE_OUTCOMES.map((option) => {
                const selected = draft.pre.outcome === option.key;
                const toneClass =
                  option.tone === "win"
                    ? selected
                      ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                      : "hover:bg-emerald-50/50"
                    : option.tone === "loss"
                      ? selected
                        ? "border-red-500 bg-red-50 text-red-700"
                        : "hover:bg-red-50/50"
                      : selected
                        ? "border-slate-500 bg-slate-100 text-slate-700"
                        : "hover:bg-muted";
                return (
                  <button key={option.key} type="button" onClick={() => setDraftField((prev) => ({ ...prev, pre: { ...prev.pre, outcome: option.key } }))} className={["rounded-xl border p-3 text-left text-sm font-semibold transition", toneClass].join(" ")}>
                    {option.title}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-2xl border bg-card/60 p-4">
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Chart screenshots</h3>
          <p className="text-sm text-muted-foreground">Each timeframe below has its own separate upload section.</p>

          {timeframeConfig.layout === "single-row" ? (
            <div className={["mt-3 grid gap-3", timeframeZones.length >= 6 ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"].join(" ")}>
              {timeframeZones.map((tf) => renderStripZone(tf, singleRowAspect))}
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{timeframeConfig.row1Label ?? "Row 1"}</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{(timeframeConfig.row1 ?? []).map((tf) => renderStripZone(tf, "aspect-[4/3]"))}</div>
              </div>
              <div className="border-t" />
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{timeframeConfig.row2Label ?? "Row 2"}</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{(timeframeConfig.row2 ?? []).map((tf) => renderStripZone(tf, "aspect-[4/3]"))}</div>
              </div>
            </div>
          )}

          <p className="mt-3 text-center text-xs italic text-muted-foreground">{timeframeConfig.hint}</p>

          {uploadedScreenshots.length >= 2 ? (
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {uploadedScreenshots.map((tf) => {
                const image = draft.pre.screenshots[tf];
                if (!image) return null;
                return (
                  <button key={`grid-${tf}`} type="button" className="group relative aspect-video overflow-hidden rounded-xl border" onClick={() => { setActiveLightboxTf(tf); setLightboxOpen(true); }}>
                    <img src={image} alt={`${tf} view`} className="h-full w-full object-cover" />
                    <Badge className="absolute left-2 top-2 bg-black/70 text-white">{tf}</Badge>
                    <span className="absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition group-hover:bg-black/35 group-hover:opacity-100">View</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </section>
      </div>
    );
  }

  function mindsetGroup(category: MindsetCategory, label: string) {
    const items = MINDSET_ITEMS.filter((item) => item.category === category);
    return (
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
        {items.map((item) => {
          const selected = draft.during.mindsetChecks.includes(item.key);
          const toneClass =
            item.category === "positive"
              ? selected
                ? "border-l-4 border-emerald-500 bg-emerald-50"
                : "hover:bg-muted"
              : item.category === "negative"
                ? selected
                  ? "border-l-4 border-red-500 bg-red-50"
                  : "hover:bg-muted"
                : selected
                  ? "border-l-4 border-slate-500 bg-slate-100"
                  : "hover:bg-muted";
          return (
            <button key={item.key} type="button" onClick={() => toggleMindset(item.key)} className={["w-full rounded-xl border p-3 text-left text-sm transition", toneClass].join(" ")}>
              <span className="font-medium">{selected ? "[x]" : "[ ]"}</span> {item.label}
            </button>
          );
        })}
      </div>
    );
  }

  function TabDuringTrade() {
    return (
      <div className="space-y-6">
        <section className="rounded-2xl border bg-card/60 p-4">
          <h3 className="text-base font-bold">What were you thinking during this trade?</h3>
          <p className="text-sm text-muted-foreground">Be honest - this helps identify patterns in your psychology.</p>
          <div className="mt-4 space-y-4">
            {mindsetGroup("positive", "Positive thoughts")}
            {mindsetGroup("negative", "Negative thoughts")}
            {mindsetGroup("neutral", "Neutral observations")}
          </div>
        </section>

        <section className="rounded-2xl border bg-card/60 p-4">
          <h3 className="text-base font-bold">Overall emotional state during this trade</h3>
          <input type="range" min={1} max={10} value={draft.during.emotionIntensity} onChange={(e) => setDraftField((prev) => ({ ...prev, during: { ...prev.during, emotionIntensity: Number(e.target.value) } }))} className="mt-3 w-full" />
          <p className="mt-2 text-sm text-muted-foreground">{draft.during.emotionIntensity} / 10 - {emotionText(draft.during.emotionIntensity)}</p>
        </section>

        <section className="rounded-2xl border bg-card/60 p-4">
          <Label>What did you do while in the trade?</Label>
          <Textarea rows={5} className="mt-2" placeholder="e.g. I moved SL to cost after 15 min..." value={draft.during.managementNotes} onChange={(e) => setDraftField((prev) => ({ ...prev, during: { ...prev.during, managementNotes: e.target.value } }))} />
        </section>
      </div>
    );
  }

  function TabAfterTrade() {
    return (
      <div className="space-y-6">
        <section className="rounded-2xl border bg-card/60 p-4">
          <h3 className="text-base font-bold">Mistakes in this trade</h3>
          <p className="text-sm text-muted-foreground">Select all that apply - be brutally honest.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={["rounded-full border px-3 py-1 text-xs font-semibold", draft.after.noMistakes ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "hover:bg-muted"].join(" ")} onClick={() => setDraftField((prev) => ({ ...prev, after: { ...prev.after, noMistakes: !prev.after.noMistakes, mistakes: [] } }))}>
              No mistakes - clean trade
            </button>
            {MISTAKE_OPTIONS.map((item) => {
              const selected = draft.after.mistakes.includes(item) && !draft.after.noMistakes;
              return (
                <button key={item} type="button" className={["rounded-full border px-3 py-1 text-xs font-semibold transition", selected ? "border-red-500 bg-red-50 text-red-700" : "hover:bg-muted"].join(" ")} onClick={() => toggleMistake(item)}>
                  {item}
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border bg-card/60 p-4">
          <div>
            <Label>What went well in this trade?</Label>
            <Textarea rows={3} className="mt-1" value={draft.after.wentWell} onChange={(e) => setDraftField((prev) => ({ ...prev, after: { ...prev.after, wentWell: e.target.value } }))} />
          </div>
          <div>
            <Label>What would I do differently next time?</Label>
            <Textarea rows={3} className="mt-1" value={draft.after.doDifferently} onChange={(e) => setDraftField((prev) => ({ ...prev, after: { ...prev.after, doDifferently: e.target.value } }))} />
          </div>
          <div>
            <Label>Key lesson from this trade</Label>
            <Textarea rows={2} className="mt-1" value={draft.after.keyLesson} onChange={(e) => setDraftField((prev) => ({ ...prev, after: { ...prev.after, keyLesson: e.target.value } }))} />
            <Button type="button" variant="outline" className="mt-2" onClick={() => void saveLessonToPlaybook()}>
              Save as playbook rule
            </Button>
          </div>
        </section>

        <section className="rounded-2xl border bg-card/60 p-4">
          <h3 className="text-base font-bold">Rate your execution quality</h3>
          <p className="text-sm text-muted-foreground">Not the outcome - rate how well you traded.</p>
          <div className="mt-3 flex gap-2">
            {Array.from({ length: 5 }, (_, idx) => idx + 1).map((star) => (
              <button key={star} type="button" onClick={() => setDraftField((prev) => ({ ...prev, after: { ...prev.after, qualityScore: star } }))} className={["rounded-xl border px-4 py-2 text-2xl", draft.after.qualityScore >= star ? "border-amber-400 bg-amber-50 text-amber-600" : "hover:bg-muted"].join(" ")}>
                ★
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{QUALITY_TEXT[draft.after.qualityScore] ?? QUALITY_TEXT[0]}</p>
        </section>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/45 p-3" onClick={() => onOpenChange(false)}>
      <div className="flex h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border bg-card" onClick={(e) => e.stopPropagation()}>
        <header className="sticky top-0 z-20 border-b bg-card/95 p-3 backdrop-blur">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm">
              <span className="font-bold">{trade.symbol}</span>
              <Badge className={trade.side === "long" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}>{trade.side}</Badge>
              <Badge variant="outline">{marketBadgeLabel(marketType)}</Badge>
              <span className="text-muted-foreground">{new Date(trade.openedAt).toLocaleDateString()}</span>
              {headerPnl !== null ? (
                <div className="ml-2">
                  <Badge className={headerPnl >= 0 ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}>P&L {currencyConfig.format(headerPnl)}</Badge>
                  {btcInr !== null ? <p className="text-[11px] text-muted-foreground">~ {new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(btcInr)}</p> : null}
                </div>
              ) : null}
            </div>
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            {tabButton("pre", "1. Pre Trade Plan")}
            {tabButton("during", "2. During Trade")}
            {tabButton("after", "3. After Trade Review")}
          </div>
        </header>

        <div className="flex-1 overflow-auto p-4">
          {activeTab === "pre" ? <TabPreTrade /> : null}
          {activeTab === "during" ? <TabDuringTrade /> : null}
          {activeTab === "after" ? <TabAfterTrade /> : null}
        </div>

        <div className="sticky bottom-0 z-20 border-t bg-card/95 p-3 backdrop-blur">
          <div className="flex items-center justify-end gap-2">
            {saving ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : null}
            <Button type="button" onClick={() => void persistDraft("Journal saved")}> 
              <Save className="mr-1 h-4 w-4" />
              Save Journal
            </Button>
          </div>
        </div>
      </div>

      {lightboxOpen ? (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80" onClick={() => setLightboxOpen(false)}>
          <div className="relative h-[92vh] w-[96vw]" onClick={(e) => e.stopPropagation()}>
            <Badge className="absolute left-1/2 top-3 -translate-x-1/2 bg-black/70 text-white">{activeLightboxTf}</Badge>
            <button type="button" className="absolute right-3 top-3 rounded-full bg-black/60 p-2 text-white" onClick={() => setLightboxOpen(false)}>
              <X className="h-4 w-4" />
            </button>

            <button type="button" className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/60 p-2 text-white" onClick={() => moveLightbox(-1)}>
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/60 p-2 text-white" onClick={() => moveLightbox(1)}>
              <ChevronRight className="h-5 w-5" />
            </button>

            <img src={draft.pre.screenshots[activeLightboxTf] ?? ""} alt={activeLightboxTf} className="h-full w-full object-contain" />

            <div className="absolute bottom-4 left-1/2 flex w-[90vw] -translate-x-1/2 gap-2 overflow-x-auto rounded-xl bg-black/60 p-2">
              {timeframeZones.map((tf) => {
                const image = draft.pre.screenshots[tf];
                return (
                  <button key={`thumb-${tf}`} type="button" className={["relative h-14 w-24 shrink-0 overflow-hidden rounded border", activeLightboxTf === tf ? "border-primary" : "border-transparent"].join(" ")} onClick={() => setActiveLightboxTf(tf)}>
                    {image ? <img src={image} alt={tf} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-[10px] text-white/80">{tf}</div>}
                    <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[9px] text-white">{tf}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
