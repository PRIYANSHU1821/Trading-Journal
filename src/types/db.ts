export type AssetType = "stock" | "option" | "forex" | "crypto" | "futures";
export type Direction = "long" | "short";
export type TradeStatus = "open" | "closed";
export type TagCategory = "setup" | "mistake" | "emotion";

export interface Account {
  id: number;
  name: string;
  broker: string | null;
  currency: string;
  initialBalance: number;
  createdAt: string;
}

export interface CreateAccountInput {
  name: string;
  broker?: string | null;
  currency: string;
  initialBalance: number;
}

export interface UpdateAccountInput {
  name?: string;
  broker?: string | null;
  currency?: string;
  initialBalance?: number;
}

export interface TradeRecord {
  id: number;
  accountId: number;
  symbol: string;
  assetType: AssetType;
  direction: Direction;
  entryDate: string;
  exitDate: string | null;
  entryPrice: number;
  exitPrice: number | null;
  quantity: number;
  fees: number;
  pnl: number | null;
  pnlPercent: number | null;
  status: TradeStatus;
  setupTag: string | null;
  notes: string | null;
  screenshots: string[];
  rating: number | null;
  createdAt: string;
}

export interface CreateTradeRecordInput {
  accountId: number;
  symbol: string;
  assetType: AssetType;
  direction: Direction;
  entryDate: string;
  exitDate?: string | null;
  entryPrice: number;
  exitPrice?: number | null;
  quantity: number;
  fees?: number;
  pnl?: number | null;
  pnlPercent?: number | null;
  status: TradeStatus;
  setupTag?: string | null;
  notes?: string | null;
  screenshots?: string[];
  rating?: number | null;
}

export interface UpdateTradeRecordInput {
  accountId?: number;
  symbol?: string;
  assetType?: AssetType;
  direction?: Direction;
  entryDate?: string;
  exitDate?: string | null;
  entryPrice?: number;
  exitPrice?: number | null;
  quantity?: number;
  fees?: number;
  pnl?: number | null;
  pnlPercent?: number | null;
  status?: TradeStatus;
  setupTag?: string | null;
  notes?: string | null;
  screenshots?: string[];
  rating?: number | null;
}

export interface Tag {
  id: number;
  name: string;
  color: string;
  category: TagCategory;
}

export interface CreateTagInput {
  name: string;
  color: string;
  category: TagCategory;
}

export interface UpdateTagInput {
  name?: string;
  color?: string;
  category?: TagCategory;
}

export interface TradeTag {
  tradeId: number;
  tagId: number;
}

export interface DailyNote {
  id: number;
  date: string;
  content: string;
  marketConditions: string | null;
  mood: number | null;
}

export interface CreateDailyNoteInput {
  date: string;
  content: string;
  marketConditions?: string | null;
  mood?: number | null;
}

export interface UpdateDailyNoteInput {
  date?: string;
  content?: string;
  marketConditions?: string | null;
  mood?: number | null;
}

export interface Playbook {
  id: number;
  name: string;
  description: string | null;
  rules: unknown;
  createdAt: string;
}

export interface CreatePlaybookInput {
  name: string;
  description?: string | null;
  rules: unknown;
}

export interface UpdatePlaybookInput {
  name?: string;
  description?: string | null;
  rules?: unknown;
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  accounts: Array<{
    id: number;
    name: string;
    broker: string | null;
    currency: string;
    initial_balance: number;
    created_at: string;
  }>;
  tags: Array<{
    id: number;
    name: string;
    color: string;
    category: TagCategory;
  }>;
  trades: Array<{
    id: number;
    account_id: number;
    symbol: string;
    asset_type: AssetType;
    direction: Direction;
    entry_date: string;
    exit_date: string | null;
    entry_price: number;
    exit_price: number | null;
    quantity: number;
    fees: number;
    pnl: number | null;
    pnl_percent: number | null;
    status: TradeStatus;
    setup_tag: string | null;
    notes: string | null;
    screenshots: string;
    rating: number | null;
    created_at: string;
  }>;
  tradeTags: Array<{
    trade_id: number;
    tag_id: number;
  }>;
  dailyNotes: Array<{
    id: number;
    date: string;
    content: string;
    market_conditions: string | null;
    mood: number | null;
  }>;
  playbooks: Array<{
    id: number;
    name: string;
    description: string | null;
    rules: string;
    created_at: string;
  }>;
}
