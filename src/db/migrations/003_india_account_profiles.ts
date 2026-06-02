import type Database from "better-sqlite3";

export function apply003IndiaAccountProfiles(db: Database.Database): void {
  const ensureProfiles = db.transaction(() => {
    db.prepare(
      `
        INSERT INTO accounts (id, name, broker, currency, initial_balance)
        VALUES
          (1, 'NSE/BSE Stocks', 'Zerodha', 'INR', 500000),
          (2, 'Index & Stock Options', 'Groww', 'INR', 300000),
          (3, 'Futures', 'Angel One', 'INR', 400000),
          (4, 'Bitcoin / Crypto', 'Binance', 'USDT', 5000),
          (5, 'Forex', 'ICICI Direct', 'INR', 200000)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          broker = excluded.broker,
          currency = excluded.currency,
          initial_balance = excluded.initial_balance
      `
    ).run();

    db.prepare(
      `
        UPDATE trades
        SET account_id = CASE asset_type
          WHEN 'stock' THEN 1
          WHEN 'option' THEN 2
          WHEN 'futures' THEN 3
          WHEN 'crypto' THEN 4
          WHEN 'forex' THEN 5
          ELSE 1
        END
      `
    ).run();

    db.prepare("DELETE FROM accounts WHERE id NOT IN (1, 2, 3, 4, 5)").run();
  });

  ensureProfiles();
}
