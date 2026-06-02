import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Trade } from "@shared/trade";
import { APP_EVENT_NEW_TRADE, dispatchAppEvent } from "@/lib/uiEvents";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  trades: Trade[];
}

interface CommandItem {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

export function CommandPalette({ open, onClose, trades }: CommandPaletteProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  const commands = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      { id: "nav-dashboard", label: "Go to Dashboard", run: () => navigate("/") },
      { id: "nav-trades", label: "Go to Trades", run: () => navigate("/trades") },
      { id: "nav-analytics", label: "Go to Analytics", run: () => navigate("/analytics") },
      { id: "nav-journal", label: "Go to Journal", run: () => navigate("/journal") },
      { id: "nav-playbooks", label: "Go to Playbooks", run: () => navigate("/playbooks") },
      { id: "nav-import", label: "Go to Import / Export", run: () => navigate("/import-export") },
      { id: "nav-settings", label: "Go to Settings", run: () => navigate("/settings") },
      {
        id: "action-new-trade",
        label: "Create New Trade",
        hint: "Ctrl+N",
        run: () => {
          navigate("/trades");
          dispatchAppEvent(APP_EVENT_NEW_TRADE);
        }
      }
    ];

    const tradeHits = trades.slice(0, 100).map((trade) => ({
      id: `trade-${trade.id}`,
      label: `Open trade #${trade.id} ${trade.symbol}`,
      hint: `${trade.side} ${trade.quantity}`,
      run: () => navigate("/trades")
    }));

    return [...base, ...tradeHits];
  }, [navigate, trades]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands.slice(0, 24);
    return commands
      .filter((item) => `${item.label} ${item.hint ?? ""}`.toLowerCase().includes(q))
      .slice(0, 24);
  }, [commands, query]);

  useEffect(() => {
    setIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setIndex((prev) => Math.min(prev + 1, Math.max(0, filtered.length - 1)));
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setIndex((prev) => Math.max(0, prev - 1));
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const item = filtered[index];
        if (!item) return;
        item.run();
        onClose();
      }
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filtered, index, onClose, open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[90] bg-black/35 p-4" onClick={onClose}>
      <div className="mx-auto mt-[8vh] w-full max-w-2xl rounded-2xl border bg-card shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="border-b p-3">
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search trades, navigate pages, run actions..."
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
          />
        </div>
        <div className="max-h-[420px] overflow-auto p-2">
          {filtered.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={[
                "flex w-full items-center justify-between rounded-lg px-3 py-2 text-left",
                idx === index ? "bg-primary text-primary-foreground" : "hover:bg-muted"
              ].join(" ")}
              onClick={() => {
                item.run();
                onClose();
              }}
            >
              <span className="text-sm font-semibold">{item.label}</span>
              {item.hint ? <span className="text-xs opacity-80">{item.hint}</span> : null}
            </button>
          ))}
          {filtered.length === 0 ? <div className="px-3 py-8 text-center text-sm text-muted-foreground">No results</div> : null}
        </div>
      </div>
    </div>
  );
}
