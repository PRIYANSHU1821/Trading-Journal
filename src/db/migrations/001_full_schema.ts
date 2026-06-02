import type Database from "better-sqlite3";

function tableExists(db: Database.Database, tableName: string): boolean {
  const row = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(tableName);
  return Boolean(row);
}

function columnExists(db: Database.Database, tableName: string, columnName: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return rows.some((r) => r.name === columnName);
}

export function apply001FullSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      broker TEXT,
      currency TEXT NOT NULL,
      initial_balance REAL NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS tags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('setup', 'mistake', 'emotion')),
      UNIQUE(name, category)
    );

    CREATE TABLE IF NOT EXISTS daily_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL UNIQUE,
      content TEXT NOT NULL,
      market_conditions TEXT,
      mood INTEGER CHECK(mood BETWEEN 1 AND 5)
    );

    CREATE TABLE IF NOT EXISTS playbooks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT,
      rules TEXT NOT NULL CHECK(json_valid(rules)),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    INSERT INTO accounts (id, name, broker, currency, initial_balance)
    SELECT 1, 'NSE/BSE Stocks', 'Zerodha', 'INR', 500000
    WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE id = 1);
  `);

  if (!tableExists(db, "trades")) {
    db.exec(`
      CREATE TABLE trades (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id INTEGER NOT NULL,
        symbol TEXT NOT NULL,
        asset_type TEXT NOT NULL CHECK(asset_type IN ('stock', 'option', 'forex', 'crypto', 'futures')),
        direction TEXT NOT NULL CHECK(direction IN ('long', 'short')),
        entry_date TEXT NOT NULL,
        exit_date TEXT,
        entry_price REAL NOT NULL,
        exit_price REAL,
        quantity REAL NOT NULL,
        fees REAL NOT NULL DEFAULT 0,
        pnl REAL,
        pnl_percent REAL,
        status TEXT NOT NULL CHECK(status IN ('open', 'closed')),
        setup_tag TEXT,
        notes TEXT,
        screenshots TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(screenshots)),
        rating INTEGER CHECK(rating BETWEEN 1 AND 5),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE RESTRICT
      );
    `);
  } else if (!columnExists(db, "trades", "account_id")) {
    db.exec(`
      CREATE TABLE trades_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id INTEGER NOT NULL,
        symbol TEXT NOT NULL,
        asset_type TEXT NOT NULL CHECK(asset_type IN ('stock', 'option', 'forex', 'crypto', 'futures')),
        direction TEXT NOT NULL CHECK(direction IN ('long', 'short')),
        entry_date TEXT NOT NULL,
        exit_date TEXT,
        entry_price REAL NOT NULL,
        exit_price REAL,
        quantity REAL NOT NULL,
        fees REAL NOT NULL DEFAULT 0,
        pnl REAL,
        pnl_percent REAL,
        status TEXT NOT NULL CHECK(status IN ('open', 'closed')),
        setup_tag TEXT,
        notes TEXT,
        screenshots TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(screenshots)),
        rating INTEGER CHECK(rating BETWEEN 1 AND 5),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE RESTRICT
      );

      INSERT INTO trades_new (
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
      )
      SELECT
        id,
        1,
        symbol,
        'stock',
        CASE WHEN side = 'short' THEN 'short' ELSE 'long' END,
        opened_at,
        closed_at,
        entry_price,
        exit_price,
        quantity,
        0,
        CASE WHEN exit_price IS NOT NULL THEN (exit_price - entry_price) * quantity ELSE NULL END,
        CASE WHEN exit_price IS NOT NULL AND entry_price <> 0 THEN ((exit_price - entry_price) / entry_price) * 100 ELSE NULL END,
        CASE WHEN exit_price IS NULL THEN 'open' ELSE 'closed' END,
        NULL,
        notes,
        '[]',
        NULL,
        created_at
      FROM trades;

      DROP TABLE trades;
      ALTER TABLE trades_new RENAME TO trades;
    `);
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS trade_tags (
      trade_id INTEGER NOT NULL,
      tag_id INTEGER NOT NULL,
      PRIMARY KEY (trade_id, tag_id),
      FOREIGN KEY(trade_id) REFERENCES trades(id) ON DELETE CASCADE,
      FOREIGN KEY(tag_id) REFERENCES tags(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_trades_account_id ON trades(account_id);
    CREATE INDEX IF NOT EXISTS idx_trades_symbol ON trades(symbol);
    CREATE INDEX IF NOT EXISTS idx_trades_status ON trades(status);
    CREATE INDEX IF NOT EXISTS idx_trades_entry_date ON trades(entry_date);
    CREATE INDEX IF NOT EXISTS idx_trades_exit_date ON trades(exit_date);
    CREATE INDEX IF NOT EXISTS idx_trades_account_status_entry ON trades(account_id, status, entry_date);
    CREATE INDEX IF NOT EXISTS idx_trade_tags_tag_id ON trade_tags(tag_id);
    CREATE INDEX IF NOT EXISTS idx_tags_category ON tags(category);
    CREATE INDEX IF NOT EXISTS idx_daily_notes_date ON daily_notes(date);
    CREATE INDEX IF NOT EXISTS idx_accounts_name ON accounts(name);
  `);
}
