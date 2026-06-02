import { useEffect, useMemo, useRef, useState } from "react";
import {
  addMinutes,
  differenceInMinutes,
  endOfDay,
  format,
  formatDistanceStrict,
  isAfter,
  isBefore,
  parseISO,
  startOfDay
} from "date-fns";
import { ChevronDown, ChevronUp, FileDown, FilterX, Search, Tags, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { TradeDetailDrawer } from "@/components/trades/TradeDetailDrawer";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { APP_EVENT_FOCUS_TRADE_SEARCH } from "@/lib/uiEvents";
import { type JournalCompletionState, tradeJournalCompletionFromNotes } from "@/lib/tradeJournal";
import { getCurrencyConfig } from "@/config/currency";
import { inferIndiaAccountType, parseTaggedValue } from "@/lib/indiaProfile";
import { type MarketType, inferForexSegmentFromSymbol, marketTypeFromNotes } from "@/lib/market";
import type { CreateTradeInput, Trade, UpdateTradeInput } from "@shared/trade";

type AssetType = "stock" | "option" | "forex" | "crypto" | "futures" | "unknown";
type Status = "open" | "closed";
type SortDirection = "asc" | "desc";

type SortableColumn =
  | "date"
  | "symbol"
  | "direction"
  | "entry"
  | "exit"
  | "size"
  | "pnl"
  | "pnlPct"
  | "duration"
  | "rating"
  | "status";

interface TradeRow {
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
  status: Status;
  assetType: AssetType;
  marketType: MarketType;
  currencyCode: string;
  journalCompletion: {
    pre: JournalCompletionState;
    during: JournalCompletionState;
    after: JournalCompletionState;
  };
  notes: string;
  source: Trade;
}

interface TradesDataTableProps {
  trades: Trade[];
  onOpenJournal: (trade: Trade) => void;
  onDeleteMany: (ids: number[]) => Promise<void>;
  onCreateTrade: (payload: CreateTradeInput) => Promise<void>;
  onUpdateTrade: (payload: UpdateTradeInput) => Promise<void>;
}

const PAGE_SIZE_OPTIONS = [25, 50, 100];

function parseMetadata(notes: string | null) {
  const safe = notes ?? "";
  const lines = safe.split("\n");

  const tagsLine = lines.find((line) => line.toLowerCase().startsWith("tags:"));
  const ratingLine = lines.find((line) => line.toLowerCase().startsWith("rating:"));
  const assetLine = lines.find((line) => line.toLowerCase().startsWith("asset:"));
  const statusLine = lines.find((line) => line.toLowerCase().startsWith("status:"));

  const tags = tagsLine
    ? tagsLine
        .split(":")[1]
        ?.split(",")
        .map((tag) => tag.trim())
        .filter(Boolean) ?? []
    : [];

  const ratingMatch = ratingLine?.match(/(\d+)/);
  const rating = ratingMatch ? Number(ratingMatch[1]) : null;

  const assetRaw = assetLine?.split(":")[1]?.trim().toLowerCase() ?? "unknown";
  const assetType: AssetType = ["stock", "option", "forex", "crypto", "futures"].includes(assetRaw)
    ? (assetRaw as AssetType)
    : "unknown";

  const statusRaw = statusLine?.split(":")[1]?.trim().toLowerCase();
  const status: Status | null = statusRaw === "open" || statusRaw === "closed" ? statusRaw : null;

  return {
    tags,
    rating,
    assetType,
    status
  };
}

function mapTradesToRows(trades: Trade[]): TradeRow[] {
  return trades.map((trade) => {
    const entryDate = parseISO(trade.openedAt);
    const exitDate = trade.closedAt ? parseISO(trade.closedAt) : null;
    const metadata = parseMetadata(trade.notes);

    const effectiveStatus: Status = metadata.status ?? (trade.closedAt ? "closed" : "open");
    const accountType = inferIndiaAccountType(metadata.assetType, trade.notes);
    const forexSegmentRaw = parseTaggedValue(trade.notes, "Forex Segment");
    const forexSegment = forexSegmentRaw === "NSE_CURRENCY" || forexSegmentRaw === "NSE Currency" ? "NSE_CURRENCY" : forexSegmentRaw === "INTERNATIONAL" || forexSegmentRaw === "International" ? "INTERNATIONAL" : inferForexSegmentFromSymbol(trade.symbol);
    const marketType = marketTypeFromNotes(trade.notes, accountType, trade.symbol, forexSegment);
    const currencyCode = getCurrencyConfig(accountType.toUpperCase(), trade.symbol, forexSegment).code;

    let pnl: number | null = null;
    let pnlPct: number | null = null;

    if (trade.exitPrice !== null) {
      const raw =
        trade.side === "long"
          ? (trade.exitPrice - trade.entryPrice) * trade.quantity
          : (trade.entryPrice - trade.exitPrice) * trade.quantity;
      pnl = Number(raw.toFixed(2));
      const notional = trade.entryPrice * trade.quantity;
      pnlPct = notional > 0 ? Number(((raw / notional) * 100).toFixed(2)) : null;
    }

    return {
      id: trade.id,
      date: entryDate,
      symbol: trade.symbol,
      direction: trade.side,
      entry: trade.entryPrice,
      exit: trade.exitPrice,
      size: trade.quantity,
      pnl,
      pnlPct,
      durationMins: exitDate ? differenceInMinutes(exitDate, entryDate) : null,
      rating: metadata.rating,
      tags: metadata.tags,
      status: effectiveStatus,
      assetType: metadata.assetType,
      marketType,
      currencyCode,
      journalCompletion: tradeJournalCompletionFromNotes(trade.notes),
      notes: trade.notes ?? "",
      source: trade
    };
  });
}

function downloadCsv(fileName: string, headers: string[], rows: Array<Array<string | number>>) {
  const csv = [headers.join(","), ...rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))].join(
    "\n"
  );

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function TradesDataTable({ trades, onOpenJournal, onDeleteMany, onCreateTrade, onUpdateTrade }: TradesDataTableProps) {
  const [sortBy, setSortBy] = useState<SortableColumn>("date");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [symbolQueryInput, setSymbolQueryInput] = useState("");
  const [assetTypeFilter, setAssetTypeFilter] = useState<AssetType | "all">("all");
  const [directionFilter, setDirectionFilter] = useState<"all" | "long" | "short">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | Status>("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [pnlMin, setPnlMin] = useState("");
  const [pnlMax, setPnlMax] = useState("");

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [manualTagMap, setManualTagMap] = useState<Record<number, string[]>>({});
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(1);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [drawerTrade, setDrawerTrade] = useState<TradeRow | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; row: TradeRow } | null>(null);
  const symbolInputRef = useRef<HTMLInputElement | null>(null);

  const symbolQuery = useDebouncedValue(symbolQueryInput, 220);
  const debouncedPnlMin = useDebouncedValue(pnlMin, 220);
  const debouncedPnlMax = useDebouncedValue(pnlMax, 220);

  const rows = useMemo(() => mapTradesToRows(trades), [trades]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const row of rows) {
      for (const tag of row.tags) set.add(tag);
      const manual = manualTagMap[row.id] ?? [];
      for (const tag of manual) set.add(tag);
    }
    return ["all", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [manualTagMap, rows]);

  const filteredRows = useMemo(() => {
    const minPnl = debouncedPnlMin.trim() === "" ? null : Number(debouncedPnlMin);
    const maxPnl = debouncedPnlMax.trim() === "" ? null : Number(debouncedPnlMax);

    return rows.filter((row) => {
      const rowDate = row.date;
      if (dateFrom) {
        const fromDate = startOfDay(new Date(dateFrom));
        if (isBefore(rowDate, fromDate)) return false;
      }
      if (dateTo) {
        const toDate = endOfDay(new Date(dateTo));
        if (isAfter(rowDate, toDate)) return false;
      }

      if (symbolQuery && !row.symbol.toLowerCase().includes(symbolQuery.toLowerCase())) return false;
      if (assetTypeFilter !== "all" && row.assetType !== assetTypeFilter) return false;
      if (directionFilter !== "all" && row.direction !== directionFilter) return false;
      if (statusFilter !== "all" && row.status !== statusFilter) return false;

      const mergedTags = new Set([...(row.tags ?? []), ...(manualTagMap[row.id] ?? [])]);
      if (tagFilter !== "all" && !mergedTags.has(tagFilter)) return false;

      if (minPnl !== null && Number.isFinite(minPnl)) {
        if ((row.pnl ?? 0) < minPnl) return false;
      }
      if (maxPnl !== null && Number.isFinite(maxPnl)) {
        if ((row.pnl ?? 0) > maxPnl) return false;
      }

      return true;
    });
  }, [assetTypeFilter, dateFrom, dateTo, debouncedPnlMax, debouncedPnlMin, directionFilter, manualTagMap, rows, statusFilter, symbolQuery, tagFilter]);

  const sortedRows = useMemo(() => {
    const copy = [...filteredRows];
    copy.sort((a, b) => {
      const dir = sortDirection === "asc" ? 1 : -1;

      const aValue = (() => {
        switch (sortBy) {
          case "date":
            return a.date.getTime();
          case "symbol":
            return a.symbol;
          case "direction":
            return a.direction;
          case "entry":
            return a.entry;
          case "exit":
            return a.exit ?? -Infinity;
          case "size":
            return a.size;
          case "pnl":
            return a.pnl ?? -Infinity;
          case "pnlPct":
            return a.pnlPct ?? -Infinity;
          case "duration":
            return a.durationMins ?? -Infinity;
          case "rating":
            return a.rating ?? -Infinity;
          case "status":
            return a.status;
          default:
            return a.id;
        }
      })();

      const bValue = (() => {
        switch (sortBy) {
          case "date":
            return b.date.getTime();
          case "symbol":
            return b.symbol;
          case "direction":
            return b.direction;
          case "entry":
            return b.entry;
          case "exit":
            return b.exit ?? -Infinity;
          case "size":
            return b.size;
          case "pnl":
            return b.pnl ?? -Infinity;
          case "pnlPct":
            return b.pnlPct ?? -Infinity;
          case "duration":
            return b.durationMins ?? -Infinity;
          case "rating":
            return b.rating ?? -Infinity;
          case "status":
            return b.status;
          default:
            return b.id;
        }
      })();

      if (typeof aValue === "string" && typeof bValue === "string") {
        return aValue.localeCompare(bValue) * dir;
      }

      return ((aValue as number) - (bValue as number)) * dir;
    });

    return copy;
  }, [filteredRows, sortBy, sortDirection]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const virtualized = sortedRows.length > 1000;
  const rowHeight = 58;
  const viewportHeight = 560;
  const overscan = 8;

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const paginatedRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [page, pageSize, sortedRows]);

  const rowsForRender = virtualized ? sortedRows : paginatedRows;

  const virtualWindow = useMemo(() => {
    if (!virtualized) {
      return {
        start: 0,
        end: rowsForRender.length,
        topPad: 0,
        bottomPad: 0
      };
    }
    const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const visibleCount = Math.ceil(viewportHeight / rowHeight) + overscan * 2;
    const end = Math.min(rowsForRender.length, start + visibleCount);
    const topPad = start * rowHeight;
    const bottomPad = Math.max(0, (rowsForRender.length - end) * rowHeight);
    return { start, end, topPad, bottomPad };
  }, [overscan, rowHeight, rowsForRender.length, scrollTop, virtualized, viewportHeight]);

  const renderedRows = useMemo(
    () => rowsForRender.slice(virtualWindow.start, virtualWindow.end),
    [rowsForRender, virtualWindow.end, virtualWindow.start]
  );

  useEffect(() => {
    setFocusedIndex(0);
  }, [page, pageSize, sortBy, sortDirection, symbolQuery, dateFrom, dateTo, directionFilter, statusFilter, tagFilter, pnlMin, pnlMax, assetTypeFilter]);

  useEffect(() => {
    function onFocusSearch() {
      symbolInputRef.current?.focus();
    }
    function onCloseContextMenu() {
      setContextMenu(null);
    }

    window.addEventListener(APP_EVENT_FOCUS_TRADE_SEARCH, onFocusSearch);
    window.addEventListener("click", onCloseContextMenu);
    return () => {
      window.removeEventListener(APP_EVENT_FOCUS_TRADE_SEARCH, onFocusSearch);
      window.removeEventListener("click", onCloseContextMenu);
    };
  }, []);

  const visibleTotals = useMemo(() => {
    const closedRows = rowsForRender.filter((row) => row.status === "closed");
    const wins = closedRows.filter((row) => (row.pnl ?? 0) > 0).length;
    const pnl = rowsForRender.reduce((sum, row) => sum + (row.pnl ?? 0), 0);
    const winRate = closedRows.length ? (wins / closedRows.length) * 100 : 0;

    return {
      pnl,
      winRate
    };
  }, [rowsForRender]);

  function formatMoney(row: TradeRow, amount: number) {
    const cfg = getCurrencyConfig(inferIndiaAccountType(row.assetType, row.notes).toUpperCase(), row.symbol, inferForexSegmentFromSymbol(row.symbol));
    return cfg.format(amount);
  }

  function toggleSort(column: SortableColumn) {
    if (sortBy === column) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
      return;
    }
    setSortBy(column);
    setSortDirection("asc");
  }

  function isSelected(id: number) {
    return selectedIds.includes(id);
  }

  function toggleSelection(id: number) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function toggleVisibleSelection() {
    const visibleIds = renderedRows.map((row) => row.id);
    const allVisibleSelected = visibleIds.every((id) => selectedIds.includes(id));

    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
      return;
    }

    setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  }

  async function handleDeleteSelected() {
    if (selectedIds.length === 0) return;
    const confirmed = window.confirm(`Delete ${selectedIds.length} selected trades?`);
    if (!confirmed) return;

    await onDeleteMany(selectedIds);
    setSelectedIds([]);
  }

  function handleExportCsv() {
    const baseRows = selectedIds.length > 0 ? rows.filter((row) => selectedIds.includes(row.id)) : rowsForRender;
    downloadCsv(
      "trades-export.csv",
      ["Date", "Symbol", "Market", "Direction", "Entry", "Exit", "Size", "PnL", "PnL%", "Duration", "Rating", "Tags", "Status"],
      baseRows.map((row) => [
        format(row.date, "yyyy-MM-dd HH:mm"),
        row.symbol,
        row.marketType,
        row.direction,
        row.entry,
        row.exit ?? "",
        row.size,
        row.pnl ?? "",
        row.pnlPct ?? "",
        row.durationMins ?? "",
        row.rating ?? "",
        [...row.tags, ...(manualTagMap[row.id] ?? [])].join("|"),
        row.status
      ])
    );
  }

  function handleBulkAddTags() {
    if (selectedIds.length === 0) return;
    const value = window.prompt("Add tag(s) to selected rows (comma separated):", "");
    if (!value) return;

    const tags = value
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);

    if (tags.length === 0) return;

    setManualTagMap((prev) => {
      const next = { ...prev };
      for (const id of selectedIds) {
        const current = next[id] ?? [];
        next[id] = Array.from(new Set([...current, ...tags]));
      }
      return next;
    });
  }

  function clearFilters() {
    setDateFrom("");
    setDateTo("");
    setSymbolQueryInput("");
    setAssetTypeFilter("all");
    setDirectionFilter("all");
    setStatusFilter("all");
    setTagFilter("all");
    setPnlMin("");
    setPnlMax("");
  }

  function onTableKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (rowsForRender.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setFocusedIndex((prev) => Math.min(prev + 1, rowsForRender.length - 1));
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setFocusedIndex((prev) => Math.max(prev - 1, 0));
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      const row = rowsForRender[focusedIndex];
      if (row) setDrawerTrade(row);
    }
  }

  if (trades.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed bg-card p-10 text-center">
        <div className="mx-auto mb-4 h-28 w-28 rounded-full bg-muted/60 p-6">
          <svg viewBox="0 0 120 120" className="h-full w-full text-primary" fill="none" stroke="currentColor" strokeWidth="4">
            <path d="M15 90h90" />
            <path d="M20 78l18-20 18 10 22-30 22 22" />
            <circle cx="78" cy="38" r="6" />
          </svg>
        </div>
        <h3 className="text-xl font-bold">No trades yet</h3>
        <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
          Add your first trade to start building analytics. This table will surface P&L, duration, tags, and win-rate insights.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border bg-card p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">Filters</p>
          <p className="text-xs text-muted-foreground">Use filters to narrow entries for review and export.</p>
        </div>
        <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Date From</label>
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Date To</label>
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Symbol</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={symbolInputRef}
                className="pl-9"
                value={symbolQueryInput}
                onChange={(e) => setSymbolQueryInput(e.target.value)}
                placeholder="Search"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Asset Type</label>
            <select
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={assetTypeFilter}
              onChange={(e) => setAssetTypeFilter(e.target.value as AssetType | "all")}
            >
              <option value="all">All</option>
              <option value="stock">Stock</option>
              <option value="option">Option</option>
              <option value="forex">Forex</option>
              <option value="crypto">Crypto</option>
              <option value="futures">Futures</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Direction</label>
            <select
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={directionFilter}
              onChange={(e) => setDirectionFilter(e.target.value as "all" | "long" | "short")}
            >
              <option value="all">All</option>
              <option value="long">Long</option>
              <option value="short">Short</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Status</label>
            <select
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "all" | Status)}
            >
              <option value="all">All</option>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Tags</label>
            <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}>
              {allTags.map((tag) => (
                <option key={tag} value={tag}>
                  {tag === "all" ? "All" : tag}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">P&L Min</label>
            <Input type="number" value={pnlMin} onChange={(e) => setPnlMin(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">P&L Max</label>
            <Input type="number" value={pnlMax} onChange={(e) => setPnlMax(e.target.value)} />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={clearFilters}>
            <FilterX className="mr-1 h-4 w-4" />
            Clear Filters
          </Button>
          <Button variant="outline" size="sm" disabled={selectedIds.length === 0} onClick={handleBulkAddTags}>
            <Tags className="mr-1 h-4 w-4" />
            Add Tags ({selectedIds.length})
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportCsv}>
            <FileDown className="mr-1 h-4 w-4" />
            Export CSV
          </Button>
          <Button variant="outline" size="sm" disabled={selectedIds.length === 0} onClick={() => void handleDeleteSelected()}>
            <Trash2 className="mr-1 h-4 w-4" />
            Delete Selected
          </Button>
          <span className="ml-auto text-xs text-muted-foreground">Selected: {selectedIds.length}</span>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div
          className="max-h-[68vh] overflow-auto"
          tabIndex={0}
          onKeyDown={onTableKeyDown}
          onScroll={(event) => {
            if (!virtualized) return;
            setScrollTop(event.currentTarget.scrollTop);
          }}
        >
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-card shadow-sm">
              <tr className="border-b">
                <th className="w-10 p-2 text-left">
                  <input
                    type="checkbox"
                    checked={renderedRows.length > 0 && renderedRows.every((row) => selectedIds.includes(row.id))}
                    onChange={toggleVisibleSelection}
                  />
                </th>
                <SortableHeader title="Date" active={sortBy === "date"} direction={sortDirection} onClick={() => toggleSort("date")} />
                <SortableHeader title="Symbol" active={sortBy === "symbol"} direction={sortDirection} onClick={() => toggleSort("symbol")} />
                <SortableHeader title="Entry" active={sortBy === "entry"} direction={sortDirection} onClick={() => toggleSort("entry")} />
                <SortableHeader title="Exit" active={sortBy === "exit"} direction={sortDirection} onClick={() => toggleSort("exit")} />
                <SortableHeader title="Size" active={sortBy === "size"} direction={sortDirection} onClick={() => toggleSort("size")} />
                <SortableHeader title="P&L" active={sortBy === "pnl"} direction={sortDirection} onClick={() => toggleSort("pnl")} />
                <SortableHeader
                  title="P&L (%)"
                  active={sortBy === "pnlPct"}
                  direction={sortDirection}
                  onClick={() => toggleSort("pnlPct")}
                />
                <SortableHeader
                  title="Duration"
                  active={sortBy === "duration"}
                  direction={sortDirection}
                  onClick={() => toggleSort("duration")}
                />
                <SortableHeader
                  title="Rating"
                  active={sortBy === "rating"}
                  direction={sortDirection}
                  onClick={() => toggleSort("rating")}
                />
                <th className="p-3 text-left">Tags</th>
                <th className="p-3 text-left">Journal</th>
                <SortableHeader
                  title="Status"
                  active={sortBy === "status"}
                  direction={sortDirection}
                  onClick={() => toggleSort("status")}
                />
              </tr>
            </thead>
            <tbody>
              {virtualized && virtualWindow.topPad > 0 ? (
                <tr>
                  <td style={{ height: `${virtualWindow.topPad}px` }} colSpan={13} />
                </tr>
              ) : null}

              {renderedRows.map((row, idx) => {
                const combinedTags = Array.from(new Set([...(row.tags ?? []), ...(manualTagMap[row.id] ?? [])]));
                const absoluteIdx = idx + (virtualized ? virtualWindow.start : 0);
                const isFocused = absoluteIdx === focusedIndex;
                return (
                  <tr
                    key={row.id}
                    onClick={() => setDrawerTrade(row)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      setContextMenu({ x: event.clientX, y: event.clientY, row });
                    }}
                    className={[
                      "cursor-pointer border-b transition",
                      idx % 2 === 0 ? "bg-card" : "bg-muted/15",
                      isFocused ? "outline outline-2 outline-primary/50" : "hover:bg-muted/30"
                    ].join(" ")}
                  >
                    <td className="p-2" onClick={(event) => event.stopPropagation()}>
                      <input checked={isSelected(row.id)} type="checkbox" onChange={() => toggleSelection(row.id)} />
                    </td>
                    <td className="p-3 whitespace-nowrap">{format(row.date, "yyyy-MM-dd HH:mm")}</td>
                    <td className="p-3 font-semibold">{row.symbol}</td>
                    <td className="p-3">{formatMoney(row, row.entry)}</td>
                    <td className="p-3">{row.exit !== null ? formatMoney(row, row.exit) : "-"}</td>
                    <td className="p-3">{row.size.toLocaleString()}</td>
                    <td className={[
                      "p-3 font-semibold",
                      (row.pnl ?? 0) > 0 ? "text-emerald-700" : (row.pnl ?? 0) < 0 ? "text-red-700" : "text-foreground"
                    ].join(" ")}>
                      {row.pnl !== null ? formatMoney(row, row.pnl) : "-"}
                    </td>
                    <td className={[
                      "p-3 font-semibold",
                      (row.pnlPct ?? 0) > 0 ? "text-emerald-700" : (row.pnlPct ?? 0) < 0 ? "text-red-700" : "text-foreground"
                    ].join(" ")}>
                      {row.pnlPct !== null ? `${row.pnlPct.toFixed(2)}%` : "-"}
                    </td>
                    <td className="p-3">
                      {row.durationMins !== null
                        ? formatDistanceStrict(row.date, addMinutes(row.date, Math.max(1, row.durationMins)))
                        : "Open"}
                    </td>
                    <td className="p-3">{row.rating ? "★".repeat(Math.min(row.rating, 5)) : "-"}</td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        {combinedTags.length === 0 ? <span className="text-muted-foreground">-</span> : null}
                        {combinedTags.slice(0, 3).map((tag) => (
                          <Badge key={`${row.id}-${tag}`} variant="outline" className="text-[10px]">
                            {tag}
                          </Badge>
                        ))}
                        {combinedTags.length > 3 ? <Badge variant="outline">+{combinedTags.length - 3}</Badge> : null}
                      </div>
                    </td>
                    <td className="p-3">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 rounded-md border px-2 py-1 hover:bg-muted"
                        onClick={(event) => {
                          event.stopPropagation();
                          onOpenJournal(row.source);
                        }}
                      >
                        <JournalDots completion={row.journalCompletion} />
                      </button>
                    </td>
                    <td className="p-3">
                      <Badge className={row.status === "closed" ? "bg-slate-200 text-slate-800" : "bg-primary/10 text-primary"}>
                        {row.status}
                      </Badge>
                    </td>
                  </tr>
                );
              })}

              {virtualized && virtualWindow.bottomPad > 0 ? (
                <tr>
                  <td style={{ height: `${virtualWindow.bottomPad}px` }} colSpan={13} />
                </tr>
              ) : null}
            </tbody>
            <tfoot>
              <tr className="bg-muted/40">
                <td className="p-3" colSpan={7}>
                  Visible Totals ({rowsForRender.length} rows)
                </td>
                <td className={["p-3 font-bold", visibleTotals.pnl >= 0 ? "text-emerald-700" : "text-red-700"].join(" ")}>
                  {visibleTotals.pnl.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
                <td className="p-3" colSpan={5}>
                  Win Rate: <span className="font-bold">{visibleTotals.winRate.toFixed(1)}%</span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="flex items-center justify-between border-t p-3">
          <div className="text-sm text-muted-foreground">
            {sortedRows.length} matching trades {virtualized ? "(virtualized list)" : `· page ${page} of ${totalPages}`}
          </div>
          <div className="flex items-center gap-2">
            <label className="text-sm">Rows</label>
            <select
              className="h-9 rounded-md border bg-background px-2 text-sm"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              size="sm"
              disabled={virtualized || page <= 1}
              onClick={() => setPage((prev) => Math.max(1, prev - 1))}
            >
              Prev
            </Button>
            <Button variant="outline" size="sm" disabled={virtualized || page >= totalPages} onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}>
              Next
            </Button>
          </div>
        </div>
      </div>

      {contextMenu ? (
        <div
          className="fixed z-[85] min-w-[190px] rounded-lg border bg-card p-1 shadow-xl"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-muted"
            onClick={() => {
              setDrawerTrade(contextMenu.row);
              setContextMenu(null);
            }}
          >
            Open Details
          </button>
          <button
            type="button"
            className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-muted"
            onClick={() => {
              onOpenJournal(contextMenu.row.source);
              setContextMenu(null);
            }}
          >
            Open Journal
          </button>
          <button
            type="button"
            className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-muted"
            onClick={async () => {
              await navigator.clipboard.writeText(contextMenu.row.symbol);
              setContextMenu(null);
            }}
          >
            Copy Symbol
          </button>
          <button
            type="button"
            className="block w-full rounded px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50"
            onClick={async () => {
              await onDeleteMany([contextMenu.row.id]);
              setContextMenu(null);
            }}
          >
            Delete Trade
          </button>
        </div>
      ) : null}

      <TradeDetailDrawer
        trade={drawerTrade}
        allRows={rows}
        onClose={() => setDrawerTrade(null)}
        onDeleteTrade={async (id) => {
          await onDeleteMany([id]);
        }}
        onDuplicateTrade={onCreateTrade}
        onUpdateTrade={onUpdateTrade}
      />
    </div>
  );
}

function SortableHeader({
  title,
  active,
  direction,
  className,
  onClick
}: {
  title: string;
  active: boolean;
  direction: SortDirection;
  className?: string;
  onClick: () => void;
}) {
  return (
    <th className={["p-2 text-left", className ?? ""].join(" ")}>
      <button type="button" className="inline-flex items-center gap-1 font-semibold" onClick={onClick}>
        {title}
        {active ? direction === "asc" ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" /> : null}
      </button>
    </th>
  );
}

function JournalDots({
  completion
}: {
  completion: { pre: JournalCompletionState; during: JournalCompletionState; after: JournalCompletionState };
}) {
  const parts = [completion.pre, completion.during, completion.after];
  return (
    <span className="inline-flex items-center gap-1">
      {parts.map((state, idx) => (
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
