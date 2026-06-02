import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { formatDistanceStrict } from "date-fns";
import { Copy, Edit3, FileDown, Save, Star, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getCurrencyConfig } from "@/config/currency";
import { TIMEFRAME_CONFIGS, getTimeframeConfigKey } from "@/config/timeframes";
import { inferIndiaAccountType, parseTaggedValue } from "@/lib/indiaProfile";
import { inferForexSegmentFromSymbol } from "@/lib/market";
import { buildPsychologyChecklistSectionFromItems, ensureJournalScreenshotKeys, extractPsychologyChecklistItems, parseJournalFromNotes, upsertJournalInNotes, type PsychologyChecklistItem } from "@/lib/tradeJournal";
import type { CreateTradeInput, Trade, UpdateTradeInput } from "@shared/trade";

export interface TradeDetailRow {
  id: number;
  date: Date;
  symbol: string;
  direction: "long" | "short";
  entry: number;
  exit: number | null;
  size: number;
  pnl: number | null;
  pnlPct: number | null;
  durationMins: number | null;
  rating: number | null;
  tags: string[];
  status: "open" | "closed";
  assetType: "stock" | "option" | "forex" | "crypto" | "futures" | "unknown";
  notes: string;
  source: Trade;
}

interface TradeDetailDrawerProps {
  trade: TradeDetailRow | null;
  allRows: TradeDetailRow[];
  onClose: () => void;
  onDeleteTrade: (id: number) => Promise<void>;
  onDuplicateTrade: (payload: CreateTradeInput) => Promise<void>;
  onUpdateTrade: (payload: UpdateTradeInput) => Promise<void>;
}

interface ParsedMeta {
  body: string;
  tags: string[];
  screenshotsByTimeframe: Record<string, string>;
  legacyScreenshots: string[];
  psychologyChecklist: PsychologyChecklistItem[];
  rating: number | null;
  fees: number;
  risk: number;
  setup: string | null;
}

function parseChecklistSection(lines: string[], header: string): string[] {
  const start = lines.findIndex((line) => line.trim().toLowerCase() === header.toLowerCase());
  if (start === -1) return [];
  const items: string[] = [];

  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    if (/^[A-Za-z].*:\s*$/.test(line) && !line.startsWith("- ")) break;
    if (line.startsWith("- ")) {
      const value = line.slice(2).trim();
      if (value) items.push(value);
    }
  }

  return Array.from(new Set(items));
}

function parseNotes(notes: string): ParsedMeta {
  const lines = notes.split("\n");
  const find = (key: string) => lines.find((line) => line.toLowerCase().startsWith(`${key.toLowerCase()}:`));

  const tagsLine = find("Tags");
  const screenshotsLine = find("Screenshots");
  const ratingLine = find("Rating");
  const feesLine = find("Fees");
  const riskLine = find("Risk");
  const setupLine = find("Setup");

  const tags = tagsLine
    ? tagsLine
        .split(":")[1]
        ?.split(",")
        .map((tag) => tag.trim())
        .filter(Boolean) ?? []
    : [];

  const screenshotsByTimeframe: Record<string, string> = {};
  const legacyScreenshots: string[] = [];
  const screenshotRaw = screenshotsLine?.split(":").slice(1).join(":") ?? "";
  if (screenshotRaw) {
    for (const part of screenshotRaw.split(",").map((item) => item.trim()).filter(Boolean)) {
      const separatorIndex = part.indexOf(":");
      if (separatorIndex > -1) {
        const timeframe = part.slice(0, separatorIndex).trim();
        const value = part.slice(separatorIndex + 1).trim();
        if (timeframe && value) screenshotsByTimeframe[timeframe] = value;
      } else {
        legacyScreenshots.push(part);
      }
    }
  }

  const psychologyChecklist = extractPsychologyChecklistItems(notes);

  const ratingMatch = ratingLine?.match(/(\d+)/);
  const rating = ratingMatch ? Number(ratingMatch[1]) : null;

  const fees = Number((feesLine?.split(":")[1] ?? "0").replace(/[^\d.-]/g, ""));
  const risk = Number((riskLine?.split(":")[1] ?? "0").replace(/[^\d.-]/g, ""));
  const setup = setupLine?.split(":")[1]?.trim() ?? (tags[0] ?? null);

  const body = lines
    .filter((line) => !/^(tags|screenshots|rating|fees|risk|setup|asset|account id|status|journaldata):/i.test(line.trim()))
    .join("\n")
    .trim();

  return {
    body,
    tags,
    screenshotsByTimeframe,
    legacyScreenshots,
    psychologyChecklist,
    rating,
    fees: Number.isFinite(fees) ? fees : 0,
    risk: Number.isFinite(risk) ? risk : 0,
    setup
  };
}

function buildNotes(input: {
  body: string;
  tags: string[];
  screenshotsByTimeframe: Record<string, string>;
  psychologyChecklistItems: PsychologyChecklistItem[];
  psychologyChecklistSelected: string[];
  rating: number;
  fees: number;
  risk: number;
  setup: string | null;
}) {
  const parts: string[] = [];
  if (input.body.trim()) parts.push(input.body.trim());
  const checklistSection = buildPsychologyChecklistSectionFromItems(
    input.psychologyChecklistItems.map((item) => ({ label: item.label, checked: input.psychologyChecklistSelected.includes(item.label) }))
  );
  if (checklistSection) {
    parts.push(checklistSection);
  }
  if (input.tags.length) parts.push(`Tags: ${input.tags.join(", ")}`);
  if (input.setup) parts.push(`Setup: ${input.setup}`);
  const screenshotEntries = Object.entries(input.screenshotsByTimeframe)
    .filter(([, value]) => value.trim().length > 0)
    .map(([timeframe, value]) => `${timeframe}: ${value}`);
  if (screenshotEntries.length) parts.push(`Screenshots: ${screenshotEntries.join(", ")}`);
  if (input.rating > 0) parts.push(`Rating: ${input.rating}/5`);
  parts.push(`Fees: ${input.fees.toFixed(2)}`);
  if (input.risk > 0) parts.push(`Risk: ${input.risk.toFixed(2)}`);
  return parts.join("\n\n");
}

function isImagePath(path: string) {
  return /\.(png|jpe?g|gif|webp|bmp)$/i.test(path) || /^https?:\/\//i.test(path) || /^file:/i.test(path);
}

export function TradeDetailDrawer({
  trade,
  allRows,
  onClose,
  onDeleteTrade,
  onDuplicateTrade,
  onUpdateTrade
}: TradeDetailDrawerProps) {
  const [editMode, setEditMode] = useState(false);
  const [notesEditMode, setNotesEditMode] = useState(false);
  const [activeLightboxTf, setActiveLightboxTf] = useState<string | null>(null);
  const [notesBody, setNotesBody] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [newTag, setNewTag] = useState("");
  const [screenshotsByTimeframe, setScreenshotsByTimeframe] = useState<Record<string, string>>({});
  const [psychologyChecklistItems, setPsychologyChecklistItems] = useState<PsychologyChecklistItem[]>([]);
  const [psychologyChecklistSelected, setPsychologyChecklistSelected] = useState<string[]>([]);
  const [psychologyChecklistInput, setPsychologyChecklistInput] = useState("");
  const [rating, setRating] = useState(0);
  const [fees, setFees] = useState(0);
  const [risk, setRisk] = useState(0);
  const [setup, setSetup] = useState<string>("");
  const [editFields, setEditFields] = useState({
    symbol: "",
    side: "long" as "long" | "short",
    openedAt: "",
    closedAt: "",
    entryPrice: "",
    exitPrice: "",
    quantity: ""
  });
  const timeframeFileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const accountType = useMemo(() => inferIndiaAccountType("stock", trade?.source.notes), [trade]);
  const forexRaw = useMemo(() => parseTaggedValue(trade?.source.notes, "Forex Segment"), [trade]);
  const forexSegment = useMemo(
    () =>
      forexRaw === "NSE_CURRENCY" || forexRaw === "NSE Currency"
        ? "NSE_CURRENCY"
        : forexRaw === "INTERNATIONAL" || forexRaw === "International"
          ? "INTERNATIONAL"
          : inferForexSegmentFromSymbol(trade?.symbol),
    [forexRaw, trade]
  );
  const timeframeConfig = useMemo(() => {
    const key = getTimeframeConfigKey(accountType.toUpperCase(), trade?.symbol);
    return TIMEFRAME_CONFIGS[key] ?? TIMEFRAME_CONFIGS.GLOBAL_STANDARD;
  }, [accountType, trade]);
  const timeframeZones = timeframeConfig.zones;

  useEffect(() => {
    if (!trade) return;
    const parsed = parseNotes(trade.notes ?? "");
    const parsedJournal = ensureJournalScreenshotKeys(parseJournalFromNotes(trade.notes ?? ""), timeframeZones);
    const nextScreenshots: Record<string, string> = {};
    for (const [index, tf] of timeframeZones.entries()) {
      nextScreenshots[tf] =
        parsedJournal.pre.screenshots[tf] ??
        parsed.screenshotsByTimeframe[tf] ??
        parsed.legacyScreenshots[index] ??
        "";
    }

    setNotesBody(parsed.body);
    setTags(parsed.tags.length ? parsed.tags : trade.tags);
    setScreenshotsByTimeframe(nextScreenshots);
    setPsychologyChecklistItems(parsed.psychologyChecklist);
    setPsychologyChecklistSelected(parsed.psychologyChecklist.filter((item) => item.checked).map((item) => item.label));
    setPsychologyChecklistInput("");
    setRating(parsed.rating ?? trade.rating ?? 0);
    setFees(parsed.fees);
    setRisk(parsed.risk);
    setSetup(parsed.setup ?? "");
    setActiveLightboxTf(null);
    setEditFields({
      symbol: trade.source.symbol,
      side: trade.source.side,
      openedAt: trade.source.openedAt,
      closedAt: trade.source.closedAt ?? "",
      entryPrice: String(trade.source.entryPrice),
      exitPrice: trade.source.exitPrice == null ? "" : String(trade.source.exitPrice),
      quantity: String(trade.source.quantity)
    });
    setEditMode(false);
    setNotesEditMode(false);
  }, [timeframeZones, trade]);

  const grossPnl = useMemo(() => trade?.pnl ?? 0, [trade]);
  const netPnl = useMemo(() => grossPnl - fees, [fees, grossPnl]);
  const netPct = useMemo(() => {
    if (!trade) return 0;
    const basis = trade.entry * trade.size;
    return basis > 0 ? (netPnl / basis) * 100 : 0;
  }, [netPnl, trade]);
  const rMultiple = useMemo(() => (risk > 0 ? netPnl / risk : 0), [netPnl, risk]);

  const similarTrades = useMemo(() => {
    if (!trade) return [];
    return allRows
      .filter((row) => row.id !== trade.id)
      .filter((row) => row.symbol === trade.symbol || row.tags.some((tag) => tags.includes(tag) || tag === setup))
      .slice(0, 8);
  }, [allRows, setup, tags, trade]);

  async function handleDelete() {
    if (!trade) return;
    const confirmDelete = window.confirm(`Delete trade ${trade.symbol} #${trade.id}?`);
    if (!confirmDelete) return;
    await onDeleteTrade(trade.id);
    onClose();
  }

  async function handleDuplicate() {
    if (!trade) return;
    const nowIso = new Date().toISOString();
    await onDuplicateTrade({
      symbol: trade.source.symbol,
      side: trade.source.side,
      quantity: trade.source.quantity,
      entryPrice: trade.source.entryPrice,
      exitPrice: trade.source.exitPrice,
      openedAt: nowIso,
      closedAt: trade.source.exitPrice == null ? null : nowIso,
      notes: trade.source.notes
    });
  }

  async function persistNotesAndMeta() {
    if (!trade) return;
    const notesBase = buildNotes({
      body: notesBody,
      tags,
      screenshotsByTimeframe,
      psychologyChecklistItems,
      psychologyChecklistSelected,
      rating,
      fees,
      risk,
      setup: setup || null
    });
    const journal = ensureJournalScreenshotKeys(parseJournalFromNotes(trade.source.notes ?? ""), timeframeZones);
    for (const tf of timeframeZones) {
      journal.pre.screenshots[tf] = screenshotsByTimeframe[tf]?.trim() ? screenshotsByTimeframe[tf] : null;
    }
    const notes = upsertJournalInNotes(notesBase, journal);
    await onUpdateTrade({
      id: trade.id,
      symbol: trade.source.symbol,
      side: trade.source.side,
      quantity: trade.source.quantity,
      entryPrice: trade.source.entryPrice,
      exitPrice: trade.source.exitPrice,
      openedAt: trade.source.openedAt,
      closedAt: trade.source.closedAt,
      notes
    });
  }

  async function saveEditTrade() {
    if (!trade) return;
    const notesBase = buildNotes({
      body: notesBody,
      tags,
      screenshotsByTimeframe,
      psychologyChecklistItems,
      psychologyChecklistSelected,
      rating,
      fees,
      risk,
      setup: setup || null
    });
    const journal = ensureJournalScreenshotKeys(parseJournalFromNotes(trade.source.notes ?? ""), timeframeZones);
    for (const tf of timeframeZones) {
      journal.pre.screenshots[tf] = screenshotsByTimeframe[tf]?.trim() ? screenshotsByTimeframe[tf] : null;
    }
    const notes = upsertJournalInNotes(notesBase, journal);
    await onUpdateTrade({
      id: trade.id,
      symbol: editFields.symbol.trim().toUpperCase(),
      side: editFields.side,
      quantity: Number(editFields.quantity),
      entryPrice: Number(editFields.entryPrice),
      exitPrice: editFields.exitPrice.trim() === "" ? null : Number(editFields.exitPrice),
      openedAt: editFields.openedAt,
      closedAt: editFields.closedAt.trim() === "" ? null : editFields.closedAt,
      notes
    });
    setEditMode(false);
  }

  function addChecklistItem(section: "pre" | "during" | "post", rawValue: string) {
    const value = rawValue.trim();
    if (!value) return;
    setPsychologyChecklistItems((prev) => (prev.some((item) => item.label === value) ? prev : [...prev, { label: value, checked: true }]));
    setPsychologyChecklistSelected((prev) => (prev.includes(value) ? prev : [...prev, value]));
    setPsychologyChecklistInput("");
  }

  function removeChecklistItem(section: "pre" | "during" | "post", value: string) {
    setPsychologyChecklistItems((prev) => prev.filter((item) => item.label !== value));
    setPsychologyChecklistSelected((prev) => prev.filter((item) => item !== value));
  }

  async function setTimeframeScreenshotFromFile(tf: string, file: File | null) {
    if (!file) return;
    const dataUrl = await fileToDataUrl(file);
    setScreenshotsByTimeframe((prev) => ({ ...prev, [tf]: dataUrl }));
  }

  function exportPdfReport() {
    if (!trade) return;
    const reportWindow = window.open("", "_blank", "width=960,height=720");
    if (!reportWindow) return;

    reportWindow.document.write(`
      <html>
        <head>
          <title>Trade Report - ${trade.symbol}</title>
          <style>
            body { font-family: Segoe UI, Arial, sans-serif; padding: 24px; color: #0f172a; }
            h1 { margin-bottom: 8px; }
            .muted { color: #475569; }
            .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 16px; }
            .card { border: 1px solid #cbd5e1; border-radius: 10px; padding: 10px; }
            pre { white-space: pre-wrap; background: #f8fafc; border: 1px solid #e2e8f0; padding: 10px; border-radius: 8px; }
          </style>
        </head>
        <body>
          <h1>${trade.symbol} Trade Review</h1>
          <p class="muted">${trade.direction.toUpperCase()} · ${trade.status.toUpperCase()}</p>
          <div class="grid">
            <div class="card"><strong>Entry</strong><br/>${trade.entry}</div>
            <div class="card"><strong>Exit</strong><br/>${trade.exit ?? "-"}</div>
            <div class="card"><strong>Size</strong><br/>${trade.size}</div>
            <div class="card"><strong>Gross P&L</strong><br/>${currencyConfig.format(trade.pnl ?? 0)}</div>
            <div class="card"><strong>Net P&L</strong><br/>${currencyConfig.format(netPnl)}</div>
            <div class="card"><strong>P&L%</strong><br/>${netPct.toFixed(2)}%</div>
          </div>
          <h3>Notes</h3>
          <pre>${(trade.notes ?? "-").replace(/</g, "&lt;")}</pre>
        </body>
      </html>
    `);
    reportWindow.document.close();
    reportWindow.focus();
    reportWindow.print();
  }

  if (!trade) {
    return null;
  }

  const currencyConfig = getCurrencyConfig(accountType.toUpperCase(), trade.symbol, forexSegment);
  const lightboxImage = activeLightboxTf ? screenshotsByTimeframe[activeLightboxTf] ?? null : null;
  const lightboxOrder = timeframeZones.filter((tf) => (screenshotsByTimeframe[tf] ?? "").trim().length > 0);

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[1px] transition-opacity duration-300"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className="fixed inset-y-0 right-0 z-50 w-full max-w-5xl overflow-y-auto border-l bg-card shadow-2xl transition-transform duration-300 animate-in slide-in-from-right"
        role="dialog"
        aria-label="Trade detail"
      >
        <div className="sticky top-0 z-10 border-b bg-card/95 p-4 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl font-black tracking-tight">{trade.symbol}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                <Badge className={trade.direction === "long" ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}>
                  {trade.direction === "long" ? "Long" : "Short"}
                </Badge>
                <Badge variant="outline">{trade.status}</Badge>
                <span className="text-muted-foreground">
                  {new Date(trade.source.openedAt).toLocaleString()} - {trade.source.closedAt ? new Date(trade.source.closedAt).toLocaleString() : "Open"}
                </span>
              </div>
            </div>
            <div className="text-right">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Net P&L</p>
              <p className={[
                "text-3xl font-black",
                netPnl > 0 ? "text-emerald-700" : netPnl < 0 ? "text-red-700" : "text-foreground"
              ].join(" ")}>
                {currencyConfig.format(netPnl)}
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditMode((prev) => !prev)}>
              <Edit3 className="mr-1 h-4 w-4" />
              Edit Trade
            </Button>
            <Button variant="outline" size="sm" onClick={() => void handleDuplicate()}>
              <Copy className="mr-1 h-4 w-4" />
              Duplicate
            </Button>
            <Button variant="outline" size="sm" onClick={() => void handleDelete()}>
              <Trash2 className="mr-1 h-4 w-4" />
              Delete
            </Button>
            <Button variant="outline" size="sm" onClick={exportPdfReport}>
              <FileDown className="mr-1 h-4 w-4" />
              Export PDF
            </Button>
            <Button variant="outline" size="sm" onClick={onClose}>
              <X className="mr-1 h-4 w-4" />
              Close
            </Button>
          </div>
        </div>

        <div className="space-y-5 p-4">
          {editMode ? (
            <div className="rounded-2xl border bg-muted/20 p-4">
              <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted-foreground">Edit Mode</h3>
              <div className="grid gap-3 md:grid-cols-4">
                <Input value={editFields.symbol} onChange={(e) => setEditFields((p) => ({ ...p, symbol: e.target.value }))} placeholder="Symbol" />
                <select
                  className="h-10 rounded-md border bg-background px-3 text-sm"
                  value={editFields.side}
                  onChange={(e) => setEditFields((p) => ({ ...p, side: e.target.value as "long" | "short" }))}
                >
                  <option value="long">Long</option>
                  <option value="short">Short</option>
                </select>
                <Input
                  type="number"
                  value={editFields.entryPrice}
                  onChange={(e) => setEditFields((p) => ({ ...p, entryPrice: e.target.value }))}
                  placeholder="Entry"
                />
                <Input
                  type="number"
                  value={editFields.exitPrice}
                  onChange={(e) => setEditFields((p) => ({ ...p, exitPrice: e.target.value }))}
                  placeholder="Exit"
                />
                <Input
                  type="number"
                  value={editFields.quantity}
                  onChange={(e) => setEditFields((p) => ({ ...p, quantity: e.target.value }))}
                  placeholder="Quantity"
                />
                <Input
                  value={editFields.openedAt}
                  onChange={(e) => setEditFields((p) => ({ ...p, openedAt: e.target.value }))}
                  placeholder="Opened ISO"
                />
                <Input
                  value={editFields.closedAt}
                  onChange={(e) => setEditFields((p) => ({ ...p, closedAt: e.target.value }))}
                  placeholder="Closed ISO"
                />
              </div>
              <div className="mt-3">
                <Button size="sm" onClick={() => void saveEditTrade()}>
                  <Save className="mr-1 h-4 w-4" />
                  Save Trade
                </Button>
              </div>
            </div>
          ) : null}

          <section className="rounded-2xl border p-4">
            <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-muted-foreground">Trade Metrics</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
              <Metric label="Entry" value={trade.entry.toFixed(4)} />
              <Metric label="Exit" value={trade.exit?.toFixed(4) ?? "-"} />
              <Metric label="Size" value={trade.size.toString()} />
              <Metric label="Fees" value={currencyConfig.format(fees)} />
              <Metric label="Gross P&L" value={currencyConfig.format(grossPnl)} className={grossPnl >= 0 ? "text-emerald-700" : "text-red-700"} />
              <Metric label="Net P&L" value={currencyConfig.format(netPnl)} className={netPnl >= 0 ? "text-emerald-700" : "text-red-700"} />
              <Metric label="P&L%" value={`${netPct.toFixed(2)}%`} className={netPct >= 0 ? "text-emerald-700" : "text-red-700"} />
              <Metric
                label="Duration"
                value={trade.durationMins ? formatDistanceStrict(trade.date, new Date(trade.date.getTime() + trade.durationMins * 60000)) : "Open"}
              />
              <Metric label="R-Multiple" value={risk > 0 ? `${rMultiple.toFixed(2)}R` : "Set risk"} />
              <Metric label="Risk" value={risk > 0 ? currencyConfig.format(risk) : "-"} />
            </div>
          </section>

          <section className="rounded-2xl border p-4">
            <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted-foreground">Tags & Setup</h3>
            <div className="mb-2 flex flex-wrap gap-2">
              {tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                  className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary"
                  title="Remove tag"
                >
                  {tag} ×
                </button>
              ))}
              {tags.length === 0 ? <span className="text-sm text-muted-foreground">No tags yet</span> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input className="max-w-[240px]" value={newTag} placeholder="Add tag" onChange={(e) => setNewTag(e.target.value)} />
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const cleaned = newTag.trim();
                  if (!cleaned) return;
                  setTags((prev) => Array.from(new Set([...prev, cleaned])));
                  if (!setup) setSetup(cleaned);
                  setNewTag("");
                }}
              >
                Add Tag
              </Button>
              <Input className="max-w-[240px]" value={setup} placeholder="Setup tag" onChange={(e) => setSetup(e.target.value)} />
              <Input
                className="max-w-[160px]"
                type="number"
                step="0.01"
                value={fees}
                placeholder="Fees"
                onChange={(e) => setFees(Number(e.target.value) || 0)}
              />
              <Input
                className="max-w-[160px]"
                type="number"
                step="0.01"
                value={risk}
                placeholder="Risk"
                onChange={(e) => setRisk(Number(e.target.value) || 0)}
              />
              <Button size="sm" onClick={() => void persistNotesAndMeta()}>
                Save Meta
              </Button>
            </div>
          </section>

          <section className="rounded-2xl border p-4">
            <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted-foreground">Context</h3>
            <p className="mb-3 text-xs text-muted-foreground">Edit trade context with checklist items and screenshots mapped to each timeframe.</p>

            <div className="grid gap-3 md:grid-cols-3">
              <ChecklistEditor
                title="Psycology"
                items={psychologyChecklistItems.map((item) => item.label)}
                selected={psychologyChecklistSelected}
                inputValue={psychologyChecklistInput}
                onInputChange={setPsychologyChecklistInput}
                onToggle={(value) =>
                  setPsychologyChecklistSelected((prev) => (prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]))
                }
                onAdd={() => addChecklistItem("pre", psychologyChecklistInput)}
                onRemove={(value) => removeChecklistItem("pre", value)}
              />
            </div>

            <div className="mt-4 space-y-2">
              <p className="text-sm font-semibold">Screenshots By Timeframe</p>
              <p className="text-xs text-muted-foreground">Use the same timeframe structure as New Trade.</p>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {timeframeZones.map((tf) => {
                  const path = screenshotsByTimeframe[tf] ?? "";
                  return (
                    <div key={tf} className="space-y-2 rounded-xl border bg-card p-3">
                      <div className="rounded-md border bg-muted/30 px-3 py-2">
                        <p className="text-sm font-bold">{tf} Timeframe</p>
                      </div>
                      <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-dashed bg-muted/20">
                        {path ? (
                          <button
                            type="button"
                            className="h-full w-full"
                            onClick={() => setActiveLightboxTf(tf)}
                          >
                            {isImagePath(path) ? (
                              <img src={path} alt={path} className="h-full w-full object-contain bg-black/5" />
                            ) : (
                              <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-2 text-center text-xs text-muted-foreground">
                                <Upload className="h-4 w-4" />
                                <span>{path}</span>
                              </div>
                            )}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted-foreground"
                            onClick={() => timeframeFileRefs.current[tf]?.click()}
                          >
                            <Upload className="h-4 w-4" />
                            <span className="text-xs font-medium">Upload {tf} screenshot</span>
                          </button>
                        )}
                        {path ? (
                          <button
                            type="button"
                            className="absolute right-2 top-2 rounded-full bg-black/60 p-1 text-white"
                            onClick={() => setScreenshotsByTimeframe((prev) => ({ ...prev, [tf]: "" }))}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        ) : null}
                        <input
                          ref={(node) => {
                            timeframeFileRefs.current[tf] = node;
                          }}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(event) => {
                            void setTimeframeScreenshotFromFile(tf, event.target.files?.[0] ?? null);
                          }}
                        />
                      </div>
                      <Input
                        value={path}
                        placeholder="Image path or URL"
                        onChange={(event) => setScreenshotsByTimeframe((prev) => ({ ...prev, [tf]: event.target.value }))}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-3">
              <Button size="sm" onClick={() => void persistNotesAndMeta()}>
                Save Context
              </Button>
            </div>
          </section>

          <section className="rounded-2xl border p-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Notes</h3>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setNotesEditMode((prev) => !prev)}>
                  {notesEditMode ? "Preview" : "Edit"}
                </Button>
                <Button size="sm" onClick={() => void persistNotesAndMeta()}>
                  Save Notes
                </Button>
              </div>
            </div>
            {notesEditMode ? (
              <Textarea rows={8} value={notesBody} onChange={(e) => setNotesBody(e.target.value)} />
            ) : (
              <div className="prose prose-sm max-w-none rounded-md border bg-muted/20 p-3">
                <ReactMarkdown>{notesBody || "_No notes for this trade._"}</ReactMarkdown>
              </div>
            )}
          </section>

          <section className="rounded-2xl border p-4">
            <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted-foreground">Trade Rating</h3>
            <div className="flex items-center gap-1">
              {Array.from({ length: 5 }, (_, i) => i + 1).map((value) => (
                <button key={value} type="button" onClick={() => setRating(value)}>
                  <Star className={["h-7 w-7", rating >= value ? "fill-amber-400 text-amber-500" : "text-muted-foreground"].join(" ")} />
                </button>
              ))}
              <Button size="sm" variant="outline" onClick={() => void persistNotesAndMeta()}>
                Save Rating
              </Button>
            </div>
          </section>

          <section className="rounded-2xl border p-4">
            <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-muted-foreground">Similar Trades</h3>
            {similarTrades.length === 0 ? (
              <p className="text-sm text-muted-foreground">No similar trades found.</p>
            ) : (
              <div className="space-y-2">
                {similarTrades.map((item) => (
                  <div key={item.id} className="flex items-center justify-between rounded-lg border bg-muted/20 px-3 py-2 text-sm">
                    <div>
                      <p className="font-semibold">
                        {item.symbol} · {item.direction.toUpperCase()}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {item.tags.slice(0, 3).join(", ") || "No tags"}
                      </p>
                    </div>
                    <p className={[(item.pnl ?? 0) >= 0 ? "text-emerald-700" : "text-red-700", "font-semibold"].join(" ")}>
                      {item.pnl !== null ? currencyConfig.format(item.pnl) : "Open"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </aside>

      {lightboxImage ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-6" onClick={() => setActiveLightboxTf(null)}>
          <div className="relative max-h-full max-w-5xl">
            {isImagePath(lightboxImage) ? (
              <img src={lightboxImage} alt={lightboxImage} className="max-h-[82vh] rounded-lg border bg-card object-contain" />
            ) : (
              <div className="rounded-lg border bg-card p-6 text-sm text-white">{lightboxImage}</div>
            )}
            {lightboxOrder.length > 1 ? (
              <div className="mt-2 flex max-w-5xl gap-2 overflow-x-auto rounded-lg bg-black/50 p-2">
                {lightboxOrder.map((tf) => {
                  const path = screenshotsByTimeframe[tf] ?? "";
                  const active = tf === activeLightboxTf;
                  return (
                    <button
                      key={`thumb-${tf}`}
                      type="button"
                      className={[
                        "relative h-14 w-24 shrink-0 overflow-hidden rounded border",
                        active ? "border-primary" : "border-transparent"
                      ].join(" ")}
                      onClick={(event) => {
                        event.stopPropagation();
                        setActiveLightboxTf(tf);
                      }}
                    >
                      {isImagePath(path) ? (
                        <img src={path} alt={tf} className="h-full w-full object-contain bg-black/5" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-black/40 text-[10px] text-white/80">{tf}</div>
                      )}
                      <span className="absolute left-1 top-1 rounded bg-black/60 px-1 text-[9px] text-white">{tf}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            <button
              type="button"
              onClick={() => setActiveLightboxTf(null)}
              className="absolute -right-3 -top-3 rounded-full bg-card p-2"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

function ChecklistEditor({
  title,
  items,
  selected,
  inputValue,
  onInputChange,
  onAdd,
  onToggle,
  onRemove
}: {
  title: string;
  items: string[];
  selected: string[];
  inputValue: string;
  onInputChange: (value: string) => void;
  onAdd: () => void;
  onToggle: (value: string) => void;
  onRemove: (value: string) => void;
}) {
  return (
    <div className="space-y-2 rounded-lg border bg-muted/20 p-3">
      <p className="text-sm font-semibold">{title}</p>
      <div className="space-y-2">
        {items.map((item) => (
          <div key={`${title}-${item}`} className="flex items-center justify-between gap-2 rounded border bg-background px-2 py-1.5">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={selected.includes(item)} onChange={() => onToggle(item)} className="h-4 w-4 rounded border" />
              <span>{item}</span>
            </label>
            <Button type="button" variant="outline" className="h-7 px-2 text-xs" onClick={() => onRemove(item)}>
              Remove
            </Button>
          </div>
        ))}
        {items.length === 0 ? <p className="text-xs text-muted-foreground">No checklist items yet.</p> : null}
      </div>
      <div className="flex items-center gap-2">
        <Input value={inputValue} onChange={(event) => onInputChange(event.target.value)} placeholder="Add checklist item" />
        <Button type="button" variant="outline" onClick={onAdd}>Add</Button>
      </div>
    </div>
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

function Metric({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="rounded-lg border bg-muted/20 p-3">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={["mt-1 text-lg font-bold", className ?? ""].join(" ")}>{value}</p>
    </div>
  );
}
