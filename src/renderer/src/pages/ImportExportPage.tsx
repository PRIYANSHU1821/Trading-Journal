import { useEffect, useMemo, useState } from "react";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { type MarketScope, filterTradesForScope, belongsToScopeFromMeta, scopeDisplayLabel } from "@/lib/marketScope";
import type { CreateTradeInput, Trade } from "@shared/trade";
import type { TradeRecord } from "@shared/db";
import { useTradesStore } from "@/store/useTradesStore";

type BrokerName = "TD Ameritrade" | "Interactive Brokers" | "Robinhood" | "Webull" | "Tastytrade";
type ImportField = "symbol" | "side" | "quantity" | "entryPrice" | "exitPrice" | "openedAt" | "closedAt" | "notes";

interface ParserTemplate {
  broker: BrokerName;
  requiredHeaders: string[];
  suggestedMapping: Partial<Record<ImportField, string>>;
}

interface ParsedCandidate {
  rowIndex: number;
  trade: CreateTradeInput;
  duplicate: boolean;
}

interface ParseErrorItem {
  rowIndex: number;
  reason: string;
}

const importFields: Array<{ field: ImportField; label: string; required?: boolean }> = [
  { field: "symbol", label: "Symbol", required: true },
  { field: "side", label: "Direction (long/short)", required: true },
  { field: "quantity", label: "Quantity", required: true },
  { field: "entryPrice", label: "Entry Price", required: true },
  { field: "exitPrice", label: "Exit Price" },
  { field: "openedAt", label: "Open Date/Time", required: true },
  { field: "closedAt", label: "Close Date/Time" },
  { field: "notes", label: "Notes" }
];

const parserTemplates: ParserTemplate[] = [
  {
    broker: "TD Ameritrade",
    requiredHeaders: ["symbol", "side", "quantity", "price", "date"],
    suggestedMapping: {
      symbol: "Symbol",
      side: "Side",
      quantity: "Quantity",
      entryPrice: "Price",
      openedAt: "Date"
    }
  },
  {
    broker: "Interactive Brokers",
    requiredHeaders: ["symbol", "buy/sell", "quantity", "t. price", "date/time"],
    suggestedMapping: {
      symbol: "Symbol",
      side: "Buy/Sell",
      quantity: "Quantity",
      entryPrice: "T. Price",
      openedAt: "Date/Time"
    }
  },
  {
    broker: "Robinhood",
    requiredHeaders: ["symbol", "side", "quantity", "average_price", "created_at"],
    suggestedMapping: {
      symbol: "symbol",
      side: "side",
      quantity: "quantity",
      entryPrice: "average_price",
      openedAt: "created_at"
    }
  },
  {
    broker: "Webull",
    requiredHeaders: ["symbol", "side", "qty", "avg price", "filled time"],
    suggestedMapping: {
      symbol: "Symbol",
      side: "Side",
      quantity: "Qty",
      entryPrice: "Avg Price",
      openedAt: "Filled Time"
    }
  },
  {
    broker: "Tastytrade",
    requiredHeaders: ["symbol", "buy/sell", "qty", "price", "date"],
    suggestedMapping: {
      symbol: "Symbol",
      side: "Buy/Sell",
      quantity: "Qty",
      entryPrice: "Price",
      openedAt: "Date"
    }
  }
];

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replaceAll("_", " ");
}

function detectBroker(headers: string[]): ParserTemplate | null {
  const normalized = headers.map(normalizeHeader);
  return (
    parserTemplates.find((template) =>
      template.requiredHeaders.every((requiredHeader) => normalized.includes(normalizeHeader(requiredHeader)))
    ) ?? null
  );
}

function findHeaderMatch(headers: string[], expected: string): string | null {
  const match = headers.find((header) => normalizeHeader(header) === normalizeHeader(expected));
  return match ?? null;
}

function normalizeSide(raw: unknown): "long" | "short" | null {
  const value = String(raw ?? "").trim().toLowerCase();
  if (!value) return null;
  if (value === "long" || value === "buy" || value === "b" || value === "bot") return "long";
  if (value === "short" || value === "sell" || value === "s" || value === "sld") return "short";
  return null;
}

function parseNumber(raw: unknown): number | null {
  if (raw === null || typeof raw === "undefined") return null;
  const normalized = String(raw).replace(/[$,%\s,]/g, "");
  if (!normalized) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function parseDate(raw: unknown): string | null {
  if (raw === null || typeof raw === "undefined") return null;
  const input = String(raw).trim();
  if (!input) return null;
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function toCsv(records: TradeRecord[]): string {
  const headers = [
    "id",
    "accountId",
    "symbol",
    "assetType",
    "direction",
    "entryDate",
    "exitDate",
    "entryPrice",
    "exitPrice",
    "quantity",
    "fees",
    "pnl",
    "pnlPercent",
    "status",
    "setupTag",
    "notes",
    "screenshots",
    "rating",
    "createdAt"
  ];

  const escaped = (value: unknown) => {
    const text = value == null ? "" : String(value);
    return `"${text.replaceAll('"', '""')}"`;
  };

  const lines = [headers.join(",")];
  for (const record of records) {
    const row = [
      record.id,
      record.accountId,
      record.symbol,
      record.assetType,
      record.direction,
      record.entryDate,
      record.exitDate,
      record.entryPrice,
      record.exitPrice,
      record.quantity,
      record.fees,
      record.pnl,
      record.pnlPercent,
      record.status,
      record.setupTag,
      record.notes,
      JSON.stringify(record.screenshots),
      record.rating,
      record.createdAt
    ];
    lines.push(row.map(escaped).join(","));
  }
  return lines.join("\n");
}

function downloadBlob(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ImportExportPage({ marketScope }: { marketScope: MarketScope }) {
  const refreshTrades = useTradesStore((s) => s.refresh);
  const { showToast } = useToast();
  const [existingTrades, setExistingTrades] = useState<Trade[]>([]);
  const [tradeRecords, setTradeRecords] = useState<TradeRecord[]>([]);

  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [detectedBroker, setDetectedBroker] = useState<BrokerName | null>(null);
  const [mapping, setMapping] = useState<Partial<Record<ImportField, string>>>({});
  const [activeDraggedHeader, setActiveDraggedHeader] = useState<string | null>(null);
  const [selectedTradeId, setSelectedTradeId] = useState<number | "">("");

  useEffect(() => {
    void Promise.all([
      window.tradelog.listTrades().then(setExistingTrades),
      window.tradelog.listTradeRecords().then(setTradeRecords)
    ]);
  }, []);

  const scopedExistingTrades = useMemo(() => filterTradesForScope(existingTrades, marketScope), [existingTrades, marketScope]);
  const scopedTradeRecords = useMemo(
    () => tradeRecords.filter((record) => belongsToScopeFromMeta(record.assetType, record.symbol, record.notes, marketScope)),
    [marketScope, tradeRecords]
  );

  const parsed = useMemo(() => {
    const candidates: ParsedCandidate[] = [];
    const errors: ParseErrorItem[] = [];

    rawRows.forEach((row, index) => {
      const rowIndex = index + 2;
      const symbol = String(row[mapping.symbol ?? ""] ?? "").trim().toUpperCase();
      const side = normalizeSide(row[mapping.side ?? ""]);
      const quantity = parseNumber(row[mapping.quantity ?? ""]);
      const entryPrice = parseNumber(row[mapping.entryPrice ?? ""]);
      const openedAt = parseDate(row[mapping.openedAt ?? ""]);

      if (!symbol) {
        errors.push({ rowIndex, reason: "Missing symbol" });
        return;
      }
      if (!side) {
        errors.push({ rowIndex, reason: "Invalid side (expected long/short or buy/sell)" });
        return;
      }
      if (quantity === null || quantity <= 0) {
        errors.push({ rowIndex, reason: "Invalid quantity" });
        return;
      }
      if (entryPrice === null || entryPrice <= 0) {
        errors.push({ rowIndex, reason: "Invalid entry price" });
        return;
      }
      if (!openedAt) {
        errors.push({ rowIndex, reason: "Invalid open date/time" });
        return;
      }

      const exitPrice = parseNumber(row[mapping.exitPrice ?? ""]);
      const closedAt = parseDate(row[mapping.closedAt ?? ""]);
      const notes = String(row[mapping.notes ?? ""] ?? "").trim() || undefined;

      const trade: CreateTradeInput = {
        symbol,
        side,
        quantity,
        entryPrice,
        exitPrice,
        openedAt,
        closedAt,
        notes
      };

      const duplicate = scopedExistingTrades.some(
        (existing) =>
          existing.symbol.toUpperCase() === trade.symbol &&
          existing.side === trade.side &&
          Math.abs(existing.quantity - trade.quantity) < 0.000001 &&
          Math.abs(existing.entryPrice - trade.entryPrice) < 0.000001 &&
          new Date(existing.openedAt).getTime() === new Date(trade.openedAt).getTime()
      );

      candidates.push({ rowIndex, trade, duplicate });
    });

    return { candidates, errors };
  }, [rawRows, mapping, scopedExistingTrades]);

  async function onFileSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    const text = await file.text();
    const result = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header: string) => header.trim()
    });

    if (result.errors.length > 0) {
      setRawRows([]);
      setHeaders([]);
      showToast({ title: "CSV parse failed", description: "Please verify the file format.", type: "error" });
      return;
    }

    const parsedHeaders = result.meta.fields ?? [];
    const brokerTemplate = detectBroker(parsedHeaders);
    const autoMapping: Partial<Record<ImportField, string>> = {};

    if (brokerTemplate) {
      for (const [field, sourceHeader] of Object.entries(brokerTemplate.suggestedMapping)) {
        const matchedHeader = findHeaderMatch(parsedHeaders, sourceHeader);
        if (matchedHeader) {
          autoMapping[field as ImportField] = matchedHeader;
        }
      }
      setDetectedBroker(brokerTemplate.broker);
    } else {
      setDetectedBroker(null);
    }

    setHeaders(parsedHeaders);
    setRawRows(result.data);
    setMapping(autoMapping);
  }

  async function importConfirmedTrades() {
    const importableRows = parsed.candidates.filter((candidate) => !candidate.duplicate);
    for (const candidate of importableRows) {
      await window.tradelog.createTrade(candidate.trade);
    }

    await refreshTrades();
    setExistingTrades(await window.tradelog.listTrades());
    setTradeRecords(await window.tradelog.listTradeRecords());
    showToast({ title: `Imported ${importableRows.length} trade(s)`, type: "success" });
  }

  async function exportCsv() {
    const csv = toCsv(scopedTradeRecords);
    downloadBlob(`trades-export-${new Date().toISOString().slice(0, 10)}.csv`, new Blob([csv], { type: "text/csv" }));
    showToast({ title: "CSV exported", type: "success" });
  }

  async function exportXlsx() {
    const rows = scopedTradeRecords.map((record) => ({
      id: record.id,
      accountId: record.accountId,
      symbol: record.symbol,
      assetType: record.assetType,
      direction: record.direction,
      entryDate: record.entryDate,
      exitDate: record.exitDate,
      entryPrice: record.entryPrice,
      exitPrice: record.exitPrice,
      quantity: record.quantity,
      fees: record.fees,
      pnl: record.pnl,
      pnlPercent: record.pnlPercent,
      status: record.status,
      setupTag: record.setupTag,
      notes: record.notes,
      screenshots: record.screenshots.join(" | "),
      rating: record.rating,
      createdAt: record.createdAt
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet["!cols"] = [
      { wch: 6 },
      { wch: 9 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
      { wch: 24 },
      { wch: 24 },
      { wch: 11 },
      { wch: 11 },
      { wch: 10 },
      { wch: 9 },
      { wch: 10 },
      { wch: 10 },
      { wch: 10 },
      { wch: 12 },
      { wch: 32 },
      { wch: 26 },
      { wch: 8 },
      { wch: 24 }
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Trades");
    const buffer = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
    downloadBlob(
      `trades-export-${new Date().toISOString().slice(0, 10)}.xlsx`,
      new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
    );
    showToast({ title: "Excel exported", type: "success" });
  }

  async function exportBackup() {
    const payload = await window.tradelog.exportBackup();
    downloadBlob(
      `tradelog-backup-${new Date().toISOString().slice(0, 10)}.json`,
      new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" })
    );
    showToast({ title: "Backup exported", type: "success" });
  }

  async function restoreBackup(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const raw = await file.text();
    const payload = JSON.parse(raw);
    await window.tradelog.restoreBackup(payload);
    await refreshTrades();
    setExistingTrades(await window.tradelog.listTrades());
    setTradeRecords(await window.tradelog.listTradeRecords());
    showToast({ title: "Backup restored", description: "Database records were replaced from the backup file.", type: "success" });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Import and Export</h1>
        <p className="text-sm text-muted-foreground">Current scope: {scopeDisplayLabel(marketScope)}. Imports and exports in this view are market-scoped.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Import Trades (CSV)</CardTitle>
          <CardDescription>Automatic broker detection, drag-to-map columns, duplicate warnings, and parse errors.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>CSV File</Label>
            <Input type="file" accept=".csv,text/csv" onChange={onFileSelect} />
            <div className="text-xs text-muted-foreground">Detected parser: {detectedBroker ?? "Custom mapping"}</div>
          </div>

          {headers.length > 0 ? (
            <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
              <div className="space-y-2 rounded-xl border p-3">
                <h3 className="text-sm font-bold">Drag Source Columns</h3>
                <div className="flex flex-wrap gap-2">
                  {headers.map((header) => (
                    <button
                      key={header}
                      draggable
                      type="button"
                      onDragStart={() => setActiveDraggedHeader(header)}
                      className="rounded-md border bg-muted px-2 py-1 text-xs"
                    >
                      {header}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2 rounded-xl border p-3">
                <h3 className="text-sm font-bold">Drop onto Trade Fields</h3>
                <div className="space-y-2">
                  {importFields.map((item) => (
                    <div
                      key={item.field}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => {
                        event.preventDefault();
                        if (!activeDraggedHeader) return;
                        setMapping((prev) => ({ ...prev, [item.field]: activeDraggedHeader }));
                      }}
                      className="flex items-center justify-between rounded-md border bg-background p-2"
                    >
                      <div className="text-sm">
                        {item.label}
                        {item.required ? <span className="ml-1 text-xs text-primary">required</span> : null}
                      </div>
                      <select
                        value={mapping[item.field] ?? ""}
                        onChange={(event) =>
                          setMapping((prev) => ({
                            ...prev,
                            [item.field]: event.target.value || undefined
                          }))
                        }
                        className="h-8 rounded-md border bg-background px-2 text-xs"
                      >
                        <option value="">Not mapped</option>
                        {headers.map((header) => (
                          <option key={header} value={header}>
                            {header}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {rawRows.length > 0 ? (
            <div className="space-y-3">
              <h3 className="text-sm font-bold">Preview</h3>
              <div className="max-h-64 overflow-auto rounded-xl border">
                <table className="min-w-full text-xs">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="p-2 text-left">Row</th>
                      <th className="p-2 text-left">Symbol</th>
                      <th className="p-2 text-left">Side</th>
                      <th className="p-2 text-left">Qty</th>
                      <th className="p-2 text-left">Entry</th>
                      <th className="p-2 text-left">Opened</th>
                      <th className="p-2 text-left">Duplicate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.candidates.slice(0, 200).map((candidate) => (
                      <tr key={candidate.rowIndex} className="border-t">
                        <td className="p-2">{candidate.rowIndex}</td>
                        <td className="p-2">{candidate.trade.symbol}</td>
                        <td className="p-2">{candidate.trade.side}</td>
                        <td className="p-2">{candidate.trade.quantity}</td>
                        <td className="p-2">{candidate.trade.entryPrice}</td>
                        <td className="p-2">{new Date(candidate.trade.openedAt).toLocaleString()}</td>
                        <td className="p-2">{candidate.duplicate ? "Yes" : "No"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                <span>Valid rows: {parsed.candidates.length}</span>
                <span>Duplicates: {parsed.candidates.filter((c) => c.duplicate).length}</span>
                <span>Errors: {parsed.errors.length}</span>
              </div>

              <Button onClick={importConfirmedTrades} disabled={parsed.candidates.filter((c) => !c.duplicate).length === 0}>
                Import Non-Duplicate Trades
              </Button>
            </div>
          ) : null}

          {parsed.errors.length > 0 ? (
            <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/40 p-3 text-sm">
              <h3 className="font-semibold">Parse Errors</h3>
              <div className="max-h-40 overflow-auto">
                {parsed.errors.map((error) => (
                  <div key={`${error.rowIndex}-${error.reason}`} className="text-xs">
                    Row {error.rowIndex}: {error.reason}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Export</CardTitle>
          <CardDescription>CSV and Excel exports for all fields, per-trade PDF report, plus full JSON backup and restore.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          {scopedTradeRecords.length === 0 ? (
            <div className="md:col-span-2">
              <EmptyState title="No Trades To Export" description="Import or add trades manually, then export reports, spreadsheets, and backups." />
            </div>
          ) : null}
          <div className="space-y-2 rounded-xl border p-3">
            <h3 className="font-semibold">Trades to CSV</h3>
            <p className="text-xs text-muted-foreground">Exports all trade record fields including notes, setup tag, screenshots, and PnL metrics.</p>
            <Button onClick={exportCsv} disabled={scopedTradeRecords.length === 0}>Export CSV</Button>
          </div>

          <div className="space-y-2 rounded-xl border p-3">
            <h3 className="font-semibold">Trades to Excel (.xlsx)</h3>
            <p className="text-xs text-muted-foreground">Creates formatted sheet with sensible column widths for analytics workflows.</p>
            <Button onClick={exportXlsx} disabled={scopedTradeRecords.length === 0}>Export XLSX</Button>
          </div>

          <div className="space-y-2 rounded-xl border p-3">
            <h3 className="font-semibold">Single Trade PDF Report</h3>
            <p className="text-xs text-muted-foreground">Includes a compact chart when trade is closed, plus trade stats and notes.</p>
            <select
              value={selectedTradeId}
              onChange={(event) => setSelectedTradeId(event.target.value ? Number(event.target.value) : "")}
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            >
              <option value="">Select Trade</option>
              {scopedTradeRecords.map((record) => (
                <option key={record.id} value={record.id}>
                  #{record.id} {record.symbol} {record.direction} {record.entryDate.slice(0, 10)}
                </option>
              ))}
            </select>
            <Button
              disabled={selectedTradeId === "" || scopedTradeRecords.length === 0}
              onClick={async () => {
                if (selectedTradeId === "") return;
                await window.tradelog.exportTradePdf(selectedTradeId);
                showToast({ title: "PDF exported", type: "success" });
              }}
            >
              Export Trade PDF
            </Button>
          </div>

          <div className="space-y-2 rounded-xl border p-3">
            <h3 className="font-semibold">Full Database Backup / Restore</h3>
            <p className="text-xs text-muted-foreground">Backup includes accounts, tags, trades, trade-tags, daily notes, and playbooks.</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={exportBackup}>Export Backup (.json)</Button>
              <Input type="file" accept="application/json,.json" onChange={restoreBackup} className="max-w-[300px]" />
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
