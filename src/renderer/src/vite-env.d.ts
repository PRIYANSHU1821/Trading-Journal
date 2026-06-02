/// <reference types="vite/client" />

import type { CreateTradeInput, Trade, TradeSummary, UpdateTradeInput } from "@shared/trade";
import type {
  Account,
  BackupPayload,
  CreateAccountInput,
  CreateDailyNoteInput,
  CreatePlaybookInput,
  CreateTagInput,
  CreateTradeRecordInput,
  DailyNote,
  Playbook,
  Tag,
  TradeRecord,
  UpdateAccountInput,
  UpdateDailyNoteInput,
  UpdatePlaybookInput,
  UpdateTagInput
} from "@shared/db";

declare global {
  interface Window {
    tradelog: {
      listTrades: () => Promise<Trade[]>;
      createTrade: (payload: CreateTradeInput) => Promise<Trade>;
      updateTrade: (payload: UpdateTradeInput) => Promise<void>;
      getSummary: () => Promise<TradeSummary>;
      listTradeRecords: () => Promise<TradeRecord[]>;
      createTradeRecord: (payload: CreateTradeRecordInput) => Promise<TradeRecord>;
      deleteTrades: (ids: number[]) => Promise<void>;
      listDailyNotes: () => Promise<DailyNote[]>;
      getDailyNoteByDate: (date: string) => Promise<DailyNote | null>;
      createDailyNote: (payload: CreateDailyNoteInput) => Promise<DailyNote>;
      updateDailyNote: (id: number, payload: UpdateDailyNoteInput) => Promise<DailyNote | null>;
      listPlaybooks: () => Promise<Playbook[]>;
      createPlaybook: (payload: CreatePlaybookInput) => Promise<Playbook>;
      updatePlaybook: (id: number, payload: UpdatePlaybookInput) => Promise<Playbook | null>;
      deletePlaybook: (id: number) => Promise<void>;
      listAccounts: () => Promise<Account[]>;
      createAccount: (payload: CreateAccountInput) => Promise<Account>;
      updateAccount: (id: number, payload: UpdateAccountInput) => Promise<Account | null>;
      deleteAccount: (id: number) => Promise<boolean>;
      listTags: () => Promise<Tag[]>;
      createTag: (payload: CreateTagInput) => Promise<Tag>;
      updateTag: (id: number, payload: UpdateTagInput) => Promise<Tag | null>;
      deleteTag: (id: number) => Promise<boolean>;
      exportBackup: () => Promise<BackupPayload>;
      restoreBackup: (payload: BackupPayload) => Promise<void>;
      getDataFolder: () => Promise<string>;
      pickFolder: () => Promise<string | null>;
      exportTradePdf: (tradeId: number) => Promise<{ canceled: boolean; path?: string }>;
      windowMinimize: () => Promise<void>;
      windowToggleMaximize: () => Promise<void>;
      windowClose: () => Promise<void>;
      isWindowMaximized: () => Promise<boolean>;
      onWindowMaximizedChange: (callback: (isMaximized: boolean) => void) => () => void;
      onTrayQuickAddTrade: (callback: () => void) => () => void;
    };
  }
}

export {};
