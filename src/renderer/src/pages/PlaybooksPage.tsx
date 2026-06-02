import { useEffect, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import { Edit3, Plus, Save, Trash2, X } from "lucide-react";
import { useTradesStore } from "@/store/useTradesStore";
import { getCurrencyConfig } from "@/config/currency";
import type { MarketScope } from "@/lib/marketScope";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import type { Trade } from "@shared/trade";

type PlaybookRules = {
  entryRules: string;
  exitRules: string;
  riskManagementNotes: string;
  tags: string[];
};

type PlaybookRecord = {
  id: number;
  name: string;
  description: string | null;
  rules: unknown;
  createdAt: string;
};

function parseRuleObject(raw: unknown): PlaybookRules {
  if (!raw || typeof raw !== "object") {
    return { entryRules: "", exitRules: "", riskManagementNotes: "", tags: [] };
  }
  const source = raw as Record<string, unknown>;
  return {
    entryRules: typeof source.entryRules === "string" ? source.entryRules : "",
    exitRules: typeof source.exitRules === "string" ? source.exitRules : "",
    riskManagementNotes: typeof source.riskManagementNotes === "string" ? source.riskManagementNotes : "",
    tags: Array.isArray(source.tags) ? source.tags.filter((t): t is string => typeof t === "string") : []
  };
}

function parseTradeTags(notes: string | null): string[] {
  if (!notes) return [];
  const line = notes
    .split("\n")
    .find((item) => item.trim().toLowerCase().startsWith("tags:"));
  if (!line) return [];
  return line
    .split(":")[1]
    ?.split(",")
    .map((item) => item.trim())
    .filter(Boolean) ?? [];
}

export function PlaybooksPage({ tradesOverride, marketScope }: { tradesOverride?: Trade[]; marketScope: MarketScope }) {
  const storeTrades = useTradesStore((s) => s.trades);
  const trades = tradesOverride ?? storeTrades;
  const { showToast } = useToast();
  const marketCurrency = marketScope === "INDIAN" ? getCurrencyConfig("STOCKS") : getCurrencyConfig("FOREX");
  const [playbooks, setPlaybooks] = useState<PlaybookRecord[]>([]);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [previewMode, setPreviewMode] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [entryRules, setEntryRules] = useState("");
  const [exitRules, setExitRules] = useState("");
  const [riskNotes, setRiskNotes] = useState("");
  const [tagsInput, setTagsInput] = useState("");

  useEffect(() => {
    void (async () => {
      const data = await window.tradelog.listPlaybooks();
      setPlaybooks(data as PlaybookRecord[]);
    })();
  }, []);

  const statsByPlaybook = useMemo(() => {
    const tradeMeta = trades.map((trade) => {
      const pnl = trade.exitPrice
        ? trade.side === "long"
          ? (trade.exitPrice - trade.entryPrice) * trade.quantity
          : (trade.entryPrice - trade.exitPrice) * trade.quantity
        : 0;
      return {
        ...trade,
        tags: parseTradeTags(trade.notes),
        pnl,
        win: pnl > 0,
        closed: trade.exitPrice !== null
      };
    });

    const result = new Map<number, { totalTrades: number; winRate: number; avgPnl: number }>();
    for (const pb of playbooks) {
      const rules = parseRuleObject(pb.rules);
      const linked = tradeMeta.filter((trade) => rules.tags.some((tag) => trade.tags.includes(tag)));
      const closed = linked.filter((trade) => trade.closed);
      const wins = closed.filter((trade) => trade.win).length;
      const sum = closed.reduce((acc, trade) => acc + trade.pnl, 0);
      result.set(pb.id, {
        totalTrades: linked.length,
        winRate: closed.length ? (wins / closed.length) * 100 : 0,
        avgPnl: closed.length ? sum / closed.length : 0
      });
    }
    return result;
  }, [playbooks, trades]);

  function resetForm() {
    setEditingId(null);
    setName("");
    setDescription("");
    setEntryRules("");
    setExitRules("");
    setRiskNotes("");
    setTagsInput("");
    setPreviewMode(false);
  }

  function openCreate() {
    resetForm();
    setOpen(true);
  }

  function openEdit(playbook: PlaybookRecord) {
    const rules = parseRuleObject(playbook.rules);
    setEditingId(playbook.id);
    setName(playbook.name);
    setDescription(playbook.description ?? "");
    setEntryRules(rules.entryRules);
    setExitRules(rules.exitRules);
    setRiskNotes(rules.riskManagementNotes);
    setTagsInput(rules.tags.join(", "));
    setPreviewMode(false);
    setOpen(true);
  }

  async function submitForm() {
    const payload = {
      name: name.trim(),
      description: description.trim() || null,
      rules: {
        entryRules,
        exitRules,
        riskManagementNotes: riskNotes,
        tags: tagsInput
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      }
    };

    if (!payload.name) return;

    if (editingId) {
      const updated = await window.tradelog.updatePlaybook(editingId, payload);
      if (updated) {
        setPlaybooks((prev) => prev.map((item) => (item.id === updated.id ? (updated as PlaybookRecord) : item)));
        showToast({ title: "Playbook updated", type: "success" });
      }
    } else {
      const created = await window.tradelog.createPlaybook(payload);
      setPlaybooks((prev) => [created as PlaybookRecord, ...prev]);
      showToast({ title: "Playbook created", type: "success" });
    }

    setOpen(false);
    resetForm();
  }

  async function removePlaybook(id: number) {
    const ok = window.confirm("Delete this playbook?");
    if (!ok) return;
    await window.tradelog.deletePlaybook(id);
    setPlaybooks((prev) => prev.filter((item) => item.id !== id));
    showToast({ title: "Playbook deleted", type: "success" });
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold tracking-tight">Playbooks</h1>
        <Button onClick={openCreate}>
          <Plus className="mr-1 h-4 w-4" />
          New Playbook
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {playbooks.length === 0 ? (
          <div className="md:col-span-2 xl:col-span-3">
            <EmptyState
              title="No Playbooks Yet"
              description="Create your first playbook to codify setups, entries, exits, and risk rules."
              actionLabel="Create Playbook"
              onAction={openCreate}
            />
          </div>
        ) : null}
        {playbooks.map((playbook) => {
          const rules = parseRuleObject(playbook.rules);
          const stats = statsByPlaybook.get(playbook.id) ?? { totalTrades: 0, winRate: 0, avgPnl: 0 };
          return (
            <article key={playbook.id} className="rounded-2xl border bg-card p-4 shadow-sm">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold">{playbook.name}</h2>
                  <p className="text-sm text-muted-foreground">{playbook.description || "No description"}</p>
                </div>
                <div className="flex gap-1">
                  <Button variant="outline" size="sm" onClick={() => openEdit(playbook)}>
                    <Edit3 className="h-4 w-4" />
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => void removePlaybook(playbook.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <div className="mb-3 flex flex-wrap gap-1">
                {rules.tags.length === 0 ? <span className="text-xs text-muted-foreground">No tags mapped</span> : null}
                {rules.tags.map((tag) => (
                  <Badge key={`${playbook.id}-${tag}`} variant="outline">
                    {tag}
                  </Badge>
                ))}
              </div>

              <div className="space-y-2 rounded-xl border bg-muted/20 p-3 text-sm">
                <p>
                  <span className="font-semibold">Win Rate:</span> {stats.winRate.toFixed(1)}%
                </p>
                <p>
                  <span className="font-semibold">Avg P&L:</span> {marketCurrency.format(stats.avgPnl)}
                </p>
                <p>
                  <span className="font-semibold">Total Trades:</span> {stats.totalTrades}
                </p>
              </div>

              <div className="mt-3 space-y-2 text-sm">
                <Detail title="Entry Rules" content={rules.entryRules} />
                <Detail title="Exit Rules" content={rules.exitRules} />
                <Detail title="Risk Notes" content={rules.riskManagementNotes} />
              </div>
            </article>
          );
        })}
      </div>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) resetForm();
        }}
        title={editingId ? "Edit Playbook" : "Create Playbook"}
        description="Define setup rules, risk framework, and tag mapping."
      >
        <div className="space-y-3">
          <Input placeholder="Playbook name" value={name} onChange={(e) => setName(e.target.value)} />
          <Textarea rows={2} placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
          <Input placeholder="Mapped setup tags (comma separated)" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} />

          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setPreviewMode((prev) => !prev)}>
              {previewMode ? "Edit" : "Preview Markdown"}
            </Button>
          </div>

          {previewMode ? (
            <div className="prose prose-sm max-w-none rounded-md border bg-muted/20 p-3">
              <ReactMarkdown>{`### Entry Rules\n${entryRules || "-"}\n\n### Exit Rules\n${exitRules || "-"}\n\n### Risk Management\n${riskNotes || "-"}`}</ReactMarkdown>
            </div>
          ) : (
            <>
              <label className="text-sm font-semibold">Entry Rules (Markdown)</label>
              <Textarea rows={5} value={entryRules} onChange={(e) => setEntryRules(e.target.value)} />
              <label className="text-sm font-semibold">Exit Rules (Markdown)</label>
              <Textarea rows={5} value={exitRules} onChange={(e) => setExitRules(e.target.value)} />
              <label className="text-sm font-semibold">Risk Management Notes (Markdown)</label>
              <Textarea rows={5} value={riskNotes} onChange={(e) => setRiskNotes(e.target.value)} />
            </>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              <X className="mr-1 h-4 w-4" />
              Cancel
            </Button>
            <Button onClick={() => void submitForm()}>
              <Save className="mr-1 h-4 w-4" />
              Save Playbook
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

function Detail({ title, content }: { title: string; content: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
      <div className="prose prose-sm max-w-none">
        <ReactMarkdown>{content || "-"}</ReactMarkdown>
      </div>
    </div>
  );
}
