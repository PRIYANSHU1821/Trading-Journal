import { contextBridge, ipcRenderer } from "electron";
import type { CreateTradeInput, Trade, TradeSummary, UpdateTradeInput } from "../types/trade";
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
} from "../types/db";

const api = {
  listTrades: (): Promise<Trade[]> => ipcRenderer.invoke("trades:list"),
  createTrade: (payload: CreateTradeInput): Promise<Trade> => ipcRenderer.invoke("trades:create", payload),
  updateTrade: (payload: UpdateTradeInput): Promise<void> => ipcRenderer.invoke("trades:update", payload),
  getSummary: (): Promise<TradeSummary> => ipcRenderer.invoke("trades:summary"),
  listTradeRecords: (): Promise<TradeRecord[]> => ipcRenderer.invoke("trades:listRecords"),
  createTradeRecord: (payload: CreateTradeRecordInput): Promise<TradeRecord> =>
    ipcRenderer.invoke("trades:createRecord", payload),
  deleteTrades: (ids: number[]): Promise<void> => ipcRenderer.invoke("trades:deleteMany", ids),
  listDailyNotes: (): Promise<DailyNote[]> => ipcRenderer.invoke("dailyNotes:list"),
  getDailyNoteByDate: (date: string): Promise<DailyNote | null> => ipcRenderer.invoke("dailyNotes:getByDate", date),
  createDailyNote: (payload: CreateDailyNoteInput): Promise<DailyNote> => ipcRenderer.invoke("dailyNotes:create", payload),
  updateDailyNote: (id: number, payload: UpdateDailyNoteInput): Promise<DailyNote | null> =>
    ipcRenderer.invoke("dailyNotes:update", id, payload),
  listPlaybooks: (): Promise<Playbook[]> => ipcRenderer.invoke("playbooks:list"),
  createPlaybook: (payload: CreatePlaybookInput): Promise<Playbook> => ipcRenderer.invoke("playbooks:create", payload),
  updatePlaybook: (id: number, payload: UpdatePlaybookInput): Promise<Playbook | null> =>
    ipcRenderer.invoke("playbooks:update", id, payload),
  deletePlaybook: (id: number): Promise<void> => ipcRenderer.invoke("playbooks:delete", id),
  listAccounts: (): Promise<Account[]> => ipcRenderer.invoke("accounts:list"),
  createAccount: (payload: CreateAccountInput): Promise<Account> => ipcRenderer.invoke("accounts:create", payload),
  updateAccount: (id: number, payload: UpdateAccountInput): Promise<Account | null> =>
    ipcRenderer.invoke("accounts:update", id, payload),
  deleteAccount: (id: number): Promise<boolean> => ipcRenderer.invoke("accounts:delete", id),
  listTags: (): Promise<Tag[]> => ipcRenderer.invoke("tags:list"),
  createTag: (payload: CreateTagInput): Promise<Tag> => ipcRenderer.invoke("tags:create", payload),
  updateTag: (id: number, payload: UpdateTagInput): Promise<Tag | null> => ipcRenderer.invoke("tags:update", id, payload),
  deleteTag: (id: number): Promise<boolean> => ipcRenderer.invoke("tags:delete", id),
  exportBackup: (): Promise<BackupPayload> => ipcRenderer.invoke("backup:export"),
  restoreBackup: (payload: BackupPayload): Promise<void> => ipcRenderer.invoke("backup:restore", payload),
  getDataFolder: (): Promise<string> => ipcRenderer.invoke("app:getDataFolder"),
  pickFolder: (): Promise<string | null> => ipcRenderer.invoke("app:pickFolder"),
  exportTradePdf: (tradeId: number): Promise<{ canceled: boolean; path?: string }> =>
    ipcRenderer.invoke("exports:tradePdf", tradeId),
  windowMinimize: (): Promise<void> => ipcRenderer.invoke("app:windowMinimize"),
  windowToggleMaximize: (): Promise<void> => ipcRenderer.invoke("app:windowToggleMaximize"),
  windowClose: (): Promise<void> => ipcRenderer.invoke("app:windowClose"),
  isWindowMaximized: (): Promise<boolean> => ipcRenderer.invoke("app:isWindowMaximized"),
  onWindowMaximizedChange: (callback: (isMaximized: boolean) => void): (() => void) => {
    const listener = (_: unknown, isMaximized: boolean) => callback(isMaximized);
    ipcRenderer.on("window:maximizedChanged", listener);
    return () => ipcRenderer.removeListener("window:maximizedChanged", listener);
  },
  onTrayQuickAddTrade: (callback: () => void): (() => void) => {
    const listener = () => callback();
    ipcRenderer.on("tray:quickAddTrade", listener);
    return () => ipcRenderer.removeListener("tray:quickAddTrade", listener);
  }
};

contextBridge.exposeInMainWorld("tradelog", api);

declare global {
  interface Window {
    tradelog: typeof api;
  }
}
