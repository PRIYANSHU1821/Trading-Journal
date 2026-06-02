export const migration001 = {
  id: "001_create_trades",
  sql: `
    CREATE TABLE IF NOT EXISTS trades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      symbol TEXT NOT NULL,
      side TEXT NOT NULL CHECK(side IN ('long', 'short')),
      quantity REAL NOT NULL,
      entry_price REAL NOT NULL,
      exit_price REAL,
      opened_at TEXT NOT NULL,
      closed_at TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_trades_symbol ON trades(symbol);
    CREATE INDEX IF NOT EXISTS idx_trades_opened_at ON trades(opened_at);
  `
};
