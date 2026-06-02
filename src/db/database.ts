import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { migrations } from "./migrations";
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
  TradeTag,
  UpdateAccountInput,
  UpdateDailyNoteInput,
  UpdatePlaybookInput,
  UpdateTagInput,
  UpdateTradeRecordInput
} from "../types/db";
import type {
  CreateTradeInput as LegacyCreateTradeInput,
  Trade as LegacyTrade,
  TradeSummary
} from "../types/trade";

interface InitDatabaseInput {
  userDataPath: string;
}

export interface TradingJournalDb {
  listTrades: () => LegacyTrade[];
  createTrade: (payload: LegacyCreateTradeInput) => LegacyTrade;
  getSummary: () => TradeSummary;
  listTradeRecords: () => TradeRecord[];
  getTradeRecordById: (id: number) => TradeRecord | null;
  createTradeRecord: (input: CreateTradeRecordInput) => TradeRecord;
  updateTradeRecord: (id: number, input: UpdateTradeRecordInput) => TradeRecord | null;
  deleteTradeRecord: (id: number) => boolean;
  listAccounts: () => Account[];
  getAccountById: (id: number) => Account | null;
  createAccount: (input: CreateAccountInput) => Account;
  updateAccount: (id: number, input: UpdateAccountInput) => Account | null;
  deleteAccount: (id: number) => boolean;
  listTags: () => Tag[];
  getTagById: (id: number) => Tag | null;
  createTag: (input: CreateTagInput) => Tag;
  updateTag: (id: number, input: UpdateTagInput) => Tag | null;
  deleteTag: (id: number) => boolean;
  addTagToTrade: (tradeId: number, tagId: number) => TradeTag;
  listTradeTagsForTrade: (tradeId: number) => TradeTag[];
  removeTagFromTrade: (tradeId: number, tagId: number) => boolean;
  listDailyNotes: () => DailyNote[];
  getDailyNoteById: (id: number) => DailyNote | null;
  getDailyNoteByDate: (date: string) => DailyNote | null;
  createDailyNote: (input: CreateDailyNoteInput) => DailyNote;
  updateDailyNote: (id: number, input: UpdateDailyNoteInput) => DailyNote | null;
  deleteDailyNote: (id: number) => boolean;
  listPlaybooks: () => Playbook[];
  getPlaybookById: (id: number) => Playbook | null;
  createPlaybook: (input: CreatePlaybookInput) => Playbook;
  updatePlaybook: (id: number, input: UpdatePlaybookInput) => Playbook | null;
  deletePlaybook: (id: number) => boolean;
  exportBackup: () => BackupPayload;
  restoreBackup: (payload: BackupPayload) => void;
}

function parseJsonArray(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function mapTradeRow(row: Record<string, unknown>): TradeRecord {
  return {
    id: Number(row.id),
    accountId: Number(row.accountId),
    symbol: String(row.symbol),
    assetType: row.assetType as TradeRecord["assetType"],
    direction: row.direction as TradeRecord["direction"],
    entryDate: String(row.entryDate),
    exitDate: (row.exitDate as string | null) ?? null,
    entryPrice: Number(row.entryPrice),
    exitPrice: row.exitPrice === null ? null : Number(row.exitPrice),
    quantity: Number(row.quantity),
    fees: Number(row.fees),
    pnl: row.pnl === null ? null : Number(row.pnl),
    pnlPercent: row.pnlPercent === null ? null : Number(row.pnlPercent),
    status: row.status as TradeRecord["status"],
    setupTag: (row.setupTag as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    screenshots: parseJsonArray((row.screenshots as string | null) ?? "[]"),
    rating: row.rating === null ? null : Number(row.rating),
    createdAt: String(row.createdAt)
  };
}

function mapLegacyTrade(row: TradeRecord): LegacyTrade {
  return {
    id: row.id,
    symbol: row.symbol,
    side: row.direction,
    quantity: row.quantity,
    entryPrice: row.entryPrice,
    exitPrice: row.exitPrice,
    openedAt: row.entryDate,
    closedAt: row.exitDate,
    notes: row.notes,
    createdAt: row.createdAt
  };
}

function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const versionRow = db.prepare("SELECT version FROM schema_version LIMIT 1").get() as { version: number } | undefined;
  if (!versionRow) {
    db.prepare("INSERT INTO schema_version (version) VALUES (0)").run();
  }

  const getVersion = db.prepare("SELECT version FROM schema_version LIMIT 1");
  const setVersion = db.prepare("UPDATE schema_version SET version = ?");
  const recordMigration = db.prepare("INSERT OR IGNORE INTO schema_migrations (version, name) VALUES (?, ?)");

  const currentVersion = (getVersion.get() as { version: number }).version;

  for (const migration of migrations.sort((a, b) => a.version - b.version)) {
    if (migration.version > currentVersion) {
      const tx = db.transaction(() => {
        migration.up(db);
        recordMigration.run(migration.version, migration.name);
        setVersion.run(migration.version);
      });
      tx();
    }
  }
}

export function initDatabase({ userDataPath }: InitDatabaseInput): TradingJournalDb {
  const dbDir = path.join(userDataPath, "data");
  fs.mkdirSync(dbDir, { recursive: true });

  const dbPath = path.join(dbDir, "tradelog-pro.db");
  const db = new Database(dbPath);
  db.pragma("foreign_keys = ON");
  db.pragma("journal_mode = WAL");

  runMigrations(db);

  const listTradesStmt = db.prepare(`
    SELECT
      id,
      account_id as accountId,
      symbol,
      asset_type as assetType,
      direction,
      entry_date as entryDate,
      exit_date as exitDate,
      quantity,
      entry_price as entryPrice,
      exit_price as exitPrice,
      fees,
      pnl,
      pnl_percent as pnlPercent,
      status,
      setup_tag as setupTag,
      notes,
      screenshots,
      rating,
      created_at as createdAt
    FROM trades
    ORDER BY datetime(entry_date) DESC
  `);

  const getTradeByIdStmt = db.prepare(`
    SELECT
      id,
      account_id as accountId,
      symbol,
      asset_type as assetType,
      direction,
      entry_date as entryDate,
      exit_date as exitDate,
      quantity,
      entry_price as entryPrice,
      exit_price as exitPrice,
      fees,
      pnl,
      pnl_percent as pnlPercent,
      status,
      setup_tag as setupTag,
      notes,
      screenshots,
      rating,
      created_at as createdAt
    FROM trades
    WHERE id = ?
  `);

  const createTradeStmt = db.prepare(`
    INSERT INTO trades (
      account_id,
      symbol,
      asset_type,
      direction,
      entry_date,
      exit_date,
      entry_price,
      exit_price,
      quantity,
      fees,
      pnl,
      pnl_percent,
      status,
      setup_tag,
      notes,
      screenshots,
      rating
    ) VALUES (
      @accountId,
      @symbol,
      @assetType,
      @direction,
      @entryDate,
      @exitDate,
      @entryPrice,
      @exitPrice,
      @quantity,
      @fees,
      @pnl,
      @pnlPercent,
      @status,
      @setupTag,
      @notes,
      @screenshots,
      @rating
    )
  `);

  const defaultAccountStmt = db.prepare("SELECT id FROM accounts ORDER BY id LIMIT 1");

  const summaryStmt = db.prepare(`
    SELECT
      COUNT(*) AS totalTrades,
      COALESCE(
        SUM(CASE WHEN status = 'closed' AND COALESCE(pnl, 0) > 0 THEN 1 ELSE 0 END) * 1.0
        / NULLIF(COUNT(CASE WHEN status = 'closed' THEN 1 END), 0),
        0
      ) AS winRate,
      COALESCE(AVG(CASE WHEN status = 'closed' THEN pnl_percent END), 0) AS avgRoiPct,
      COALESCE(SUM(CASE WHEN status = 'closed' THEN COALESCE(pnl, 0) ELSE 0 END), 0) AS netPnl
    FROM trades
  `);

  const listAccountsStmt = db.prepare(`
    SELECT id, name, broker, currency, initial_balance as initialBalance, created_at as createdAt
    FROM accounts
    ORDER BY id ASC
  `);
  const getAccountByIdStmt = db.prepare(`
    SELECT id, name, broker, currency, initial_balance as initialBalance, created_at as createdAt
    FROM accounts
    WHERE id = ?
  `);
  const createAccountStmt = db.prepare(`
    INSERT INTO accounts (name, broker, currency, initial_balance)
    VALUES (@name, @broker, @currency, @initialBalance)
  `);

  const listTagsStmt = db.prepare("SELECT id, name, color, category FROM tags ORDER BY category, name");
  const getTagByIdStmt = db.prepare("SELECT id, name, color, category FROM tags WHERE id = ?");
  const createTagStmt = db.prepare("INSERT INTO tags (name, color, category) VALUES (@name, @color, @category)");

  const addTradeTagStmt = db.prepare("INSERT OR IGNORE INTO trade_tags (trade_id, tag_id) VALUES (?, ?)");
  const listTradeTagsForTradeStmt = db.prepare("SELECT trade_id as tradeId, tag_id as tagId FROM trade_tags WHERE trade_id = ?");
  const deleteTradeTagStmt = db.prepare("DELETE FROM trade_tags WHERE trade_id = ? AND tag_id = ?");

  const listDailyNotesStmt = db.prepare(
    "SELECT id, date, content, market_conditions as marketConditions, mood FROM daily_notes ORDER BY date DESC"
  );
  const getDailyNoteByIdStmt = db.prepare(
    "SELECT id, date, content, market_conditions as marketConditions, mood FROM daily_notes WHERE id = ?"
  );
  const getDailyNoteByDateStmt = db.prepare(
    "SELECT id, date, content, market_conditions as marketConditions, mood FROM daily_notes WHERE date = ?"
  );
  const createDailyNoteStmt = db.prepare(
    "INSERT INTO daily_notes (date, content, market_conditions, mood) VALUES (@date, @content, @marketConditions, @mood)"
  );

  const listPlaybooksStmt = db.prepare(
    "SELECT id, name, description, rules, created_at as createdAt FROM playbooks ORDER BY created_at DESC"
  );
  const getPlaybookByIdStmt = db.prepare(
    "SELECT id, name, description, rules, created_at as createdAt FROM playbooks WHERE id = ?"
  );
  const createPlaybookStmt = db.prepare(
    "INSERT INTO playbooks (name, description, rules) VALUES (@name, @description, @rules)"
  );

  const replaceAccountStmt = db.prepare(
    "INSERT INTO accounts (id, name, broker, currency, initial_balance, created_at) VALUES (@id, @name, @broker, @currency, @initial_balance, @created_at)"
  );
  const replaceTagStmt = db.prepare(
    "INSERT INTO tags (id, name, color, category) VALUES (@id, @name, @color, @category)"
  );
  const replaceTradeStmt = db.prepare(`
    INSERT INTO trades (
      id,
      account_id,
      symbol,
      asset_type,
      direction,
      entry_date,
      exit_date,
      entry_price,
      exit_price,
      quantity,
      fees,
      pnl,
      pnl_percent,
      status,
      setup_tag,
      notes,
      screenshots,
      rating,
      created_at
    ) VALUES (
      @id,
      @account_id,
      @symbol,
      @asset_type,
      @direction,
      @entry_date,
      @exit_date,
      @entry_price,
      @exit_price,
      @quantity,
      @fees,
      @pnl,
      @pnl_percent,
      @status,
      @setup_tag,
      @notes,
      @screenshots,
      @rating,
      @created_at
    )
  `);
  const replaceTradeTagStmt = db.prepare(
    "INSERT INTO trade_tags (trade_id, tag_id) VALUES (@trade_id, @tag_id)"
  );
  const replaceDailyNoteStmt = db.prepare(
    "INSERT INTO daily_notes (id, date, content, market_conditions, mood) VALUES (@id, @date, @content, @market_conditions, @mood)"
  );
  const replacePlaybookStmt = db.prepare(
    "INSERT INTO playbooks (id, name, description, rules, created_at) VALUES (@id, @name, @description, @rules, @created_at)"
  );

  const restoreBackupTx = db.transaction((payload: BackupPayload) => {
    db.exec("DELETE FROM trade_tags;");
    db.exec("DELETE FROM trades;");
    db.exec("DELETE FROM tags;");
    db.exec("DELETE FROM daily_notes;");
    db.exec("DELETE FROM playbooks;");
    db.exec("DELETE FROM accounts;");

    for (const row of payload.accounts) {
      replaceAccountStmt.run(row);
    }
    for (const row of payload.tags) {
      replaceTagStmt.run(row);
    }
    for (const row of payload.trades) {
      replaceTradeStmt.run(row);
    }
    for (const row of payload.tradeTags) {
      replaceTradeTagStmt.run(row);
    }
    for (const row of payload.dailyNotes) {
      replaceDailyNoteStmt.run(row);
    }
    for (const row of payload.playbooks) {
      replacePlaybookStmt.run(row);
    }

    db.exec("DELETE FROM sqlite_sequence;");
    db.exec(`
      INSERT INTO sqlite_sequence(name, seq)
      SELECT 'accounts', COALESCE(MAX(id), 0) FROM accounts
      UNION ALL
      SELECT 'tags', COALESCE(MAX(id), 0) FROM tags
      UNION ALL
      SELECT 'trades', COALESCE(MAX(id), 0) FROM trades
      UNION ALL
      SELECT 'daily_notes', COALESCE(MAX(id), 0) FROM daily_notes
      UNION ALL
      SELECT 'playbooks', COALESCE(MAX(id), 0) FROM playbooks
    `);
  });

  const tradeUpdateColumnMap: Record<keyof UpdateTradeRecordInput, string> = {
    accountId: "account_id",
    symbol: "symbol",
    assetType: "asset_type",
    direction: "direction",
    entryDate: "entry_date",
    exitDate: "exit_date",
    entryPrice: "entry_price",
    exitPrice: "exit_price",
    quantity: "quantity",
    fees: "fees",
    pnl: "pnl",
    pnlPercent: "pnl_percent",
    status: "status",
    setupTag: "setup_tag",
    notes: "notes",
    screenshots: "screenshots",
    rating: "rating"
  };

  function calculatePnl(entryPrice: number, exitPrice: number | null, quantity: number, fees: number): number | null {
    if (exitPrice === null) return null;
    return Number(((exitPrice - entryPrice) * quantity - fees).toFixed(2));
  }

  function calculatePnlPercent(entryPrice: number, exitPrice: number | null, fees: number): number | null {
    if (exitPrice === null || entryPrice === 0) return null;
    return Number((((exitPrice - entryPrice - fees) / entryPrice) * 100).toFixed(2));
  }

  function buildUpdateSql(tableName: string, updates: Record<string, unknown>) {
    const keys = Object.keys(updates);
    if (keys.length === 0) {
      return null;
    }
    const setClause = keys.map((key) => `${key} = @${key}`).join(", ");
    return {
      sql: `UPDATE ${tableName} SET ${setClause} WHERE id = @id`,
      params: updates
    };
  }

  function toDbTradeInsert(input: CreateTradeRecordInput) {
    const fees = input.fees ?? 0;
    const pnl = input.pnl ?? calculatePnl(input.entryPrice, input.exitPrice ?? null, input.quantity, fees);
    const pnlPercent =
      input.pnlPercent ?? calculatePnlPercent(input.entryPrice, input.exitPrice ?? null, fees);

    return {
      ...input,
      exitDate: input.exitDate ?? null,
      exitPrice: input.exitPrice ?? null,
      fees,
      pnl,
      pnlPercent,
      setupTag: input.setupTag ?? null,
      notes: input.notes ?? null,
      screenshots: JSON.stringify(input.screenshots ?? []),
      rating: input.rating ?? null
    };
  }

  function mapPlaybookRow(row: Record<string, unknown>): Playbook {
    let rules: unknown = null;
    try {
      rules = JSON.parse(String(row.rules));
    } catch {
      rules = null;
    }

    return {
      id: Number(row.id),
      name: String(row.name),
      description: (row.description as string | null) ?? null,
      rules,
      createdAt: String(row.createdAt)
    };
  }

  function getDefaultAccountId(): number {
    const account = defaultAccountStmt.get() as { id: number } | undefined;
    if (account) return account.id;

    const result = createAccountStmt.run({
      name: "NSE/BSE Stocks",
      broker: "Zerodha",
      currency: "INR",
      initialBalance: 500000
    });
    return Number(result.lastInsertRowid);
  }

  function getTradeRecordByIdInternal(id: number): TradeRecord | null {
    const row = getTradeByIdStmt.get(id) as Record<string, unknown> | undefined;
    return row ? mapTradeRow(row) : null;
  }

  function getAccountByIdInternal(id: number): Account | null {
    const row = getAccountByIdStmt.get(id) as Account | undefined;
    return row ?? null;
  }

  function getTagByIdInternal(id: number): Tag | null {
    const row = getTagByIdStmt.get(id) as Tag | undefined;
    return row ?? null;
  }

  function getDailyNoteByIdInternal(id: number): DailyNote | null {
    const row = getDailyNoteByIdStmt.get(id) as DailyNote | undefined;
    return row ?? null;
  }

  function getPlaybookByIdInternal(id: number): Playbook | null {
    const row = getPlaybookByIdStmt.get(id) as Record<string, unknown> | undefined;
    return row ? mapPlaybookRow(row) : null;
  }

  return {
    listTrades(): LegacyTrade[] {
      const rows = listTradesStmt.all() as Record<string, unknown>[];
      return rows.map((row) => mapLegacyTrade(mapTradeRow(row)));
    },

    createTrade(payload: LegacyCreateTradeInput): LegacyTrade {
      const accountId = getDefaultAccountId();
      const status = payload.exitPrice == null ? "open" : "closed";
      const result = createTradeStmt.run(
        toDbTradeInsert({
          accountId,
          symbol: payload.symbol,
          assetType: "stock",
          direction: payload.side,
          entryDate: payload.openedAt,
          exitDate: payload.closedAt ?? null,
          entryPrice: payload.entryPrice,
          exitPrice: payload.exitPrice ?? null,
          quantity: payload.quantity,
          notes: payload.notes ?? null,
          status
        })
      );
      const row = getTradeByIdStmt.get(result.lastInsertRowid) as Record<string, unknown>;
      return mapLegacyTrade(mapTradeRow(row));
    },

    getSummary(): TradeSummary {
      const row = summaryStmt.get() as {
        totalTrades: number;
        winRate: number;
        avgRoiPct: number;
        netPnl: number;
      };
      return {
        totalTrades: row.totalTrades,
        winRate: Number((row.winRate * 100).toFixed(1)),
        avgRoiPct: Number(row.avgRoiPct.toFixed(2)),
        netPnl: Number(row.netPnl.toFixed(2))
      };
    },

    listTradeRecords(): TradeRecord[] {
      return (listTradesStmt.all() as Record<string, unknown>[]).map(mapTradeRow);
    },

    getTradeRecordById(id: number): TradeRecord | null {
      return getTradeRecordByIdInternal(id);
    },

    createTradeRecord(input: CreateTradeRecordInput): TradeRecord {
      const result = createTradeStmt.run(toDbTradeInsert(input));
      const row = getTradeByIdStmt.get(result.lastInsertRowid) as Record<string, unknown>;
      return mapTradeRow(row);
    },

    updateTradeRecord(id: number, input: UpdateTradeRecordInput): TradeRecord | null {
      const dbPayload: Record<string, unknown> = {};
      const entries = Object.entries(input) as Array<[keyof UpdateTradeRecordInput, unknown]>;
      for (const [key, value] of entries) {
        if (typeof value !== "undefined") {
          const dbKey = tradeUpdateColumnMap[key];
          dbPayload[dbKey] = key === "screenshots" ? JSON.stringify(value) : value;
        }
      }

      const statement = buildUpdateSql("trades", dbPayload);
      if (!statement) {
        return getTradeRecordByIdInternal(id);
      }

      db.prepare(statement.sql).run({ ...statement.params, id });
      return getTradeRecordByIdInternal(id);
    },

    deleteTradeRecord(id: number): boolean {
      const result = db.prepare("DELETE FROM trades WHERE id = ?").run(id);
      return result.changes > 0;
    },

    listAccounts(): Account[] {
      return listAccountsStmt.all() as Account[];
    },

    getAccountById(id: number): Account | null {
      return getAccountByIdInternal(id);
    },

    createAccount(input: CreateAccountInput): Account {
      const result = createAccountStmt.run({
        ...input,
        broker: input.broker ?? null
      });
      return getAccountByIdStmt.get(result.lastInsertRowid) as Account;
    },

    updateAccount(id: number, input: UpdateAccountInput): Account | null {
      const statement = buildUpdateSql("accounts", {
        ...(typeof input.name !== "undefined" ? { name: input.name } : {}),
        ...(typeof input.broker !== "undefined" ? { broker: input.broker } : {}),
        ...(typeof input.currency !== "undefined" ? { currency: input.currency } : {}),
        ...(typeof input.initialBalance !== "undefined" ? { initial_balance: input.initialBalance } : {})
      });
      if (!statement) return getAccountByIdInternal(id);
      db.prepare(statement.sql).run({ ...statement.params, id });
      return getAccountByIdInternal(id);
    },

    deleteAccount(id: number): boolean {
      const result = db.prepare("DELETE FROM accounts WHERE id = ?").run(id);
      return result.changes > 0;
    },

    listTags(): Tag[] {
      return listTagsStmt.all() as Tag[];
    },

    getTagById(id: number): Tag | null {
      return getTagByIdInternal(id);
    },

    createTag(input: CreateTagInput): Tag {
      const result = createTagStmt.run(input);
      return getTagByIdStmt.get(result.lastInsertRowid) as Tag;
    },

    updateTag(id: number, input: UpdateTagInput): Tag | null {
      const statement = buildUpdateSql("tags", {
        ...(typeof input.name !== "undefined" ? { name: input.name } : {}),
        ...(typeof input.color !== "undefined" ? { color: input.color } : {}),
        ...(typeof input.category !== "undefined" ? { category: input.category } : {})
      });
      if (!statement) return getTagByIdInternal(id);
      db.prepare(statement.sql).run({ ...statement.params, id });
      return getTagByIdInternal(id);
    },

    deleteTag(id: number): boolean {
      const result = db.prepare("DELETE FROM tags WHERE id = ?").run(id);
      return result.changes > 0;
    },

    addTagToTrade(tradeId: number, tagId: number): TradeTag {
      addTradeTagStmt.run(tradeId, tagId);
      return { tradeId, tagId };
    },

    listTradeTagsForTrade(tradeId: number): TradeTag[] {
      return listTradeTagsForTradeStmt.all(tradeId) as TradeTag[];
    },

    removeTagFromTrade(tradeId: number, tagId: number): boolean {
      const result = deleteTradeTagStmt.run(tradeId, tagId);
      return result.changes > 0;
    },

    listDailyNotes(): DailyNote[] {
      return listDailyNotesStmt.all() as DailyNote[];
    },

    getDailyNoteById(id: number): DailyNote | null {
      return getDailyNoteByIdInternal(id);
    },

    getDailyNoteByDate(date: string): DailyNote | null {
      const row = getDailyNoteByDateStmt.get(date) as DailyNote | undefined;
      return row ?? null;
    },

    createDailyNote(input: CreateDailyNoteInput): DailyNote {
      const result = createDailyNoteStmt.run({
        ...input,
        marketConditions: input.marketConditions ?? null,
        mood: input.mood ?? null
      });
      return getDailyNoteByIdStmt.get(result.lastInsertRowid) as DailyNote;
    },

    updateDailyNote(id: number, input: UpdateDailyNoteInput): DailyNote | null {
      const statement = buildUpdateSql("daily_notes", {
        ...(typeof input.date !== "undefined" ? { date: input.date } : {}),
        ...(typeof input.content !== "undefined" ? { content: input.content } : {}),
        ...(typeof input.marketConditions !== "undefined" ? { market_conditions: input.marketConditions } : {}),
        ...(typeof input.mood !== "undefined" ? { mood: input.mood } : {})
      });
      if (!statement) return getDailyNoteByIdInternal(id);
      db.prepare(statement.sql).run({ ...statement.params, id });
      return getDailyNoteByIdInternal(id);
    },

    deleteDailyNote(id: number): boolean {
      const result = db.prepare("DELETE FROM daily_notes WHERE id = ?").run(id);
      return result.changes > 0;
    },

    listPlaybooks(): Playbook[] {
      return (listPlaybooksStmt.all() as Record<string, unknown>[]).map(mapPlaybookRow);
    },

    getPlaybookById(id: number): Playbook | null {
      return getPlaybookByIdInternal(id);
    },

    createPlaybook(input: CreatePlaybookInput): Playbook {
      const result = createPlaybookStmt.run({
        ...input,
        description: input.description ?? null,
        rules: JSON.stringify(input.rules ?? {})
      });
      const row = getPlaybookByIdStmt.get(result.lastInsertRowid) as Record<string, unknown>;
      return mapPlaybookRow(row);
    },

    updatePlaybook(id: number, input: UpdatePlaybookInput): Playbook | null {
      const statement = buildUpdateSql("playbooks", {
        ...(typeof input.name !== "undefined" ? { name: input.name } : {}),
        ...(typeof input.description !== "undefined" ? { description: input.description } : {}),
        ...(typeof input.rules !== "undefined" ? { rules: JSON.stringify(input.rules) } : {})
      });
      if (!statement) return getPlaybookByIdInternal(id);
      db.prepare(statement.sql).run({ ...statement.params, id });
      return getPlaybookByIdInternal(id);
    },

    deletePlaybook(id: number): boolean {
      const result = db.prepare("DELETE FROM playbooks WHERE id = ?").run(id);
      return result.changes > 0;
    },

    exportBackup(): BackupPayload {
      return {
        version: 1,
        exportedAt: new Date().toISOString(),
        accounts: db.prepare("SELECT * FROM accounts ORDER BY id ASC").all() as BackupPayload["accounts"],
        tags: db.prepare("SELECT * FROM tags ORDER BY id ASC").all() as BackupPayload["tags"],
        trades: db.prepare("SELECT * FROM trades ORDER BY id ASC").all() as BackupPayload["trades"],
        tradeTags: db.prepare("SELECT * FROM trade_tags ORDER BY trade_id, tag_id").all() as BackupPayload["tradeTags"],
        dailyNotes: db.prepare("SELECT * FROM daily_notes ORDER BY id ASC").all() as BackupPayload["dailyNotes"],
        playbooks: db.prepare("SELECT * FROM playbooks ORDER BY id ASC").all() as BackupPayload["playbooks"]
      };
    },

    restoreBackup(payload: BackupPayload): void {
      restoreBackupTx(payload);
    }
  };
}
