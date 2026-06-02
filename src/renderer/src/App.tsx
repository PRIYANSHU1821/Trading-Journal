import { useEffect, useMemo, useState, type ComponentType } from "react";
import { NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import {
  BarChart3,
  BookOpenText,
  ChevronLeft,
  ChevronRight,
  Gauge,
  Images,
  Import as ImportIcon,
  NotebookPen,
  Settings,
  Wallet
} from "lucide-react";
import { DashboardPage } from "@/pages/DashboardPage";
import { TradesPage } from "@/pages/TradesPage";
import { AnalyticsPage } from "@/pages/AnalyticsPage";
import { DailyJournalPage } from "@/pages/DailyJournalPage";
import { PastTradesPage } from "@/pages/PastTradesPage";
import { ImportExportPage } from "@/pages/ImportExportPage";
import { PlaybooksPage } from "@/pages/PlaybooksPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { useTradesStore } from "@/store/useTradesStore";
import { cn } from "@/lib/utils";
import { getCurrencyConfig } from "@/config/currency";
import { inferIndiaAccountType, parseTaggedValue } from "@/lib/indiaProfile";
import { inferForexSegmentFromSymbol, inferMarketType } from "@/lib/market";
import { type MarketScope, filterTradesForScope, scopeDisplayLabel } from "@/lib/marketScope";
import {
  APP_EVENT_FOCUS_TRADE_SEARCH,
  APP_EVENT_NEW_TRADE,
  APP_EVENT_OPEN_RECENT_JOURNAL,
  dispatchAppEvent
} from "@/lib/uiEvents";
import { CommandPalette } from "@/components/app/CommandPalette";
import { CustomTitleBar } from "@/components/app/CustomTitleBar";
import { OnboardingWizard } from "@/components/app/OnboardingWizard";

const SIDEBAR_COLLAPSE_KEY = "tradelog:sidebar-collapsed:v1";

export default function App() {
  const refresh = useTradesStore((s) => s.refresh);
  const trades = useTradesStore((s) => s.trades);
  const navigate = useNavigate();
  const location = useLocation();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === "1");
  const [marketScope, setMarketScope] = useState<MarketScope | null>(null);
  const isTradesRoute = location.pathname.startsWith("/trades") || location.pathname.startsWith("/past-trades");

  const scopedTrades = useMemo(() => {
    if (!marketScope) return [];
    return filterTradesForScope(trades, marketScope);
  }, [marketScope, trades]);

  const marketSummary = useMemo(() => {
    let inPnl = 0;
    let globalPnl = 0;
    for (const trade of scopedTrades) {
      if (trade.exitPrice === null) continue;
      const raw = trade.side === "long" ? (trade.exitPrice - trade.entryPrice) * trade.quantity : (trade.entryPrice - trade.exitPrice) * trade.quantity;
      const accountType = inferIndiaAccountType("stock", trade.notes);
      const forexRaw = parseTaggedValue(trade.notes, "Forex Segment");
      const forexSegment = forexRaw === "NSE_CURRENCY" || forexRaw === "NSE Currency" ? "NSE_CURRENCY" : forexRaw === "INTERNATIONAL" || forexRaw === "International" ? "INTERNATIONAL" : inferForexSegmentFromSymbol(trade.symbol);
      const marketType = inferMarketType(accountType, trade.symbol, forexSegment);
      if (marketType === "IN") inPnl += raw;
      else globalPnl += raw;
    }
    return {
      inPnl,
      globalPnl,
      inText: getCurrencyConfig("STOCKS").format(inPnl),
      globalText: getCurrencyConfig("CRYPTO").format(globalPnl)
    };
  }, [scopedTrades]);

  const navItems = useMemo(
    () => [
      { to: "/", label: "Dashboard", icon: Gauge },
      { to: "/trades", label: "Trades", icon: Wallet },
      { to: "/past-trades", label: "Past Trades", icon: Images },
      { to: "/analytics", label: "Analytics", icon: BarChart3 },
      { to: "/journal", label: "Journal", icon: NotebookPen },
      { to: "/playbooks", label: "Playbooks", icon: BookOpenText },
      { to: "/import-export", label: "Import", icon: ImportIcon },
      { to: "/settings", label: "Settings", icon: Settings }
    ],
    []
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    function onGlobalShortcut(event: KeyboardEvent) {
      const key = event.key.toLowerCase();

      if (event.ctrlKey && key === "k") {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (event.ctrlKey && key === "n") {
        event.preventDefault();
        navigate("/trades");
        dispatchAppEvent(APP_EVENT_NEW_TRADE);
        return;
      }

      if (event.ctrlKey && key === "f") {
        event.preventDefault();
        navigate("/trades");
        dispatchAppEvent(APP_EVENT_FOCUS_TRADE_SEARCH);
        return;
      }

      if (event.ctrlKey && key === "j") {
        event.preventDefault();
        navigate("/trades");
        dispatchAppEvent(APP_EVENT_OPEN_RECENT_JOURNAL);
        return;
      }

      if (event.ctrlKey && key === ",") {
        event.preventDefault();
        navigate("/settings");
        return;
      }

      if (!event.altKey) return;
      if (event.key === "1") {
        event.preventDefault();
        navigate("/trades");
      }
      if (event.key === "2") {
        event.preventDefault();
        navigate("/analytics");
      }
    }

    window.addEventListener("keydown", onGlobalShortcut);
    return () => window.removeEventListener("keydown", onGlobalShortcut);
  }, [navigate]);

  useEffect(() => {
    localStorage.setItem(SIDEBAR_COLLAPSE_KEY, sidebarCollapsed ? "1" : "0");
  }, [sidebarCollapsed]);

  useEffect(() => {
    const unsubscribe = window.tradelog.onTrayQuickAddTrade(() => {
      navigate("/trades");
      dispatchAppEvent(APP_EVENT_NEW_TRADE);
    });
    return unsubscribe;
  }, [navigate]);

  function handleSelectScope(scope: MarketScope) {
    setMarketScope(scope);
    navigate("/");
  }

  return (
    <div className="min-h-screen">
      <CustomTitleBar />
      <div className="p-4 sm:p-6">
        <div
          className={cn(
            "grid gap-6",
            isTradesRoute ? "w-full max-w-none" : "mx-auto max-w-7xl",
            sidebarCollapsed ? "lg:grid-cols-[76px_1fr]" : "lg:grid-cols-[220px_1fr]"
          )}
        >
          <aside className="rounded-3xl border bg-card p-3 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-2 px-1">
              {!sidebarCollapsed ? (
                <div className="flex items-center gap-2">
                  <img
                    src="/branding-logo.png"
                    alt="Trading Journal logo"
                    className="h-8 w-8 rounded-md object-cover"
                    onError={(event) => {
                      event.currentTarget.style.display = "none";
                    }}
                  />
                  <h1 className="text-2xl font-black tracking-tight">Trading Journal</h1>
                </div>
              ) : (
                <div className="text-xs font-black">TJ</div>
              )}
              <button
                type="button"
                className="rounded-md border p-1 hover:bg-muted"
                onClick={() => setSidebarCollapsed((prev) => !prev)}
                aria-label="Toggle sidebar"
              >
                {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
              </button>
            </div>

            <nav className="flex flex-col gap-2">
              {navItems.map((item) => (
                <SideLink
                  key={item.to}
                  to={item.to}
                  label={item.label}
                  icon={item.icon}
                  collapsed={sidebarCollapsed}
                />
              ))}
            </nav>
            {sidebarCollapsed ? null : (
              <div className="mt-4 space-y-2 text-xs text-muted-foreground">
                <div className="rounded-xl border bg-muted/40 p-2">{scopedTrades.length} trades tracked</div>
                <div className="rounded-xl border bg-muted/30 p-2">
                  <div className="mb-2 font-semibold">{marketScope ? scopeDisplayLabel(marketScope) : "Select market"}</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" className={["rounded border px-2 py-1", marketScope === "INDIAN" ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"].join(" ")} onClick={() => handleSelectScope("INDIAN")}>Indian</button>
                    <button type="button" className={["rounded border px-2 py-1", marketScope === "FOREX" ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"].join(" ")} onClick={() => handleSelectScope("FOREX")}>Forex</button>
                  </div>
                </div>
                <div className="rounded-xl border bg-muted/30 p-2">
                  {marketScope === "INDIAN" ? (
                    <div className="flex items-center justify-between"><span>IN Market</span><span className="font-semibold">{marketSummary.inText}</span></div>
                  ) : (
                    <div className="flex items-center justify-between"><span>FOREX</span><span className="font-semibold">{marketSummary.globalText}</span></div>
                  )}
                </div>
              </div>
            )}
          </aside>

          <main className="rounded-3xl border bg-card/80 p-4 shadow-sm sm:p-6">
            <div key={location.pathname} className="animate-page-in">
              <Routes>
                <Route path="/" element={<DashboardPage tradesOverride={scopedTrades} marketScope={marketScope ?? "INDIAN"} />} />
                <Route path="/trades" element={<TradesPage tradesOverride={scopedTrades} marketScope={marketScope ?? "INDIAN"} />} />
                <Route path="/past-trades" element={<PastTradesPage tradesOverride={scopedTrades} marketScope={marketScope ?? "INDIAN"} />} />
                <Route path="/analytics" element={<AnalyticsPage tradesOverride={scopedTrades} marketScope={marketScope ?? "INDIAN"} />} />
                <Route path="/journal" element={<DailyJournalPage tradesOverride={scopedTrades} marketScope={marketScope ?? "INDIAN"} />} />
                <Route path="/playbooks" element={<PlaybooksPage tradesOverride={scopedTrades} marketScope={marketScope ?? "INDIAN"} />} />
                <Route path="/import-export" element={<ImportExportPage marketScope={marketScope ?? "INDIAN"} />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Routes>
            </div>
          </main>
          <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} trades={scopedTrades} />
          <OnboardingWizard />
        </div>
      </div>

      {marketScope === null ? (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-2xl border bg-card p-5 shadow-2xl">
            <h2 className="text-xl font-black">Select Your Market Mode</h2>
            <p className="mt-1 text-sm text-muted-foreground">Choose one mode. The app will only show journals, trades, and values for that market.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button type="button" className="rounded-xl border p-4 text-left hover:bg-muted" onClick={() => handleSelectScope("INDIAN")}>
                <p className="font-bold">Indian Market</p>
                <p className="text-xs text-muted-foreground">INR only · stocks/options journals</p>
              </button>
              <button type="button" className="rounded-xl border p-4 text-left hover:bg-muted" onClick={() => handleSelectScope("FOREX")}>
                <p className="font-bold">Forex Market</p>
                <p className="text-xs text-muted-foreground">USD only · forex/crypto/xauusd journals</p>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SideLink({
  to,
  label,
  icon: Icon,
  collapsed
}: {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  collapsed: boolean;
}) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition",
          isActive ? "bg-primary text-primary-foreground" : "hover:bg-muted",
          collapsed ? "justify-center" : "justify-start"
        )
      }
      title={collapsed ? label : undefined}
    >
      <Icon className="h-4 w-4" />
      {collapsed ? null : <span>{label}</span>}
    </NavLink>
  );
}
