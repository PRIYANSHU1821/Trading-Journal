export type TradeSide = "long" | "short";

export interface Trade {
  id: number;
  symbol: string;
  side: TradeSide;
  quantity: number;
  entryPrice: number;
  exitPrice: number | null;
  openedAt: string;
  closedAt: string | null;
  notes: string | null;
  createdAt: string;
}

export interface CreateTradeInput {
  symbol: string;
  side: TradeSide;
  quantity: number;
  entryPrice: number;
  exitPrice?: number | null;
  openedAt: string;
  closedAt?: string | null;
  notes?: string | null;
}

export interface UpdateTradeInput {
  id: number;
  symbol: string;
  side: TradeSide;
  quantity: number;
  entryPrice: number;
  exitPrice?: number | null;
  openedAt: string;
  closedAt?: string | null;
  notes?: string | null;
}

export interface TradeSummary {
  totalTrades: number;
  winRate: number;
  avgRoiPct: number;
  netPnl: number;
}
