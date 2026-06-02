import type Database from "better-sqlite3";

export function apply002SeedDefaultAccount(db: Database.Database): void {
  const count = db.prepare("SELECT COUNT(*) as total FROM accounts").get() as { total: number };
  if (count.total === 0) {
    db.prepare(
      `
        INSERT INTO accounts (name, broker, currency, initial_balance)
        VALUES (?, ?, ?, ?)
      `
    ).run("NSE/BSE Stocks", "Zerodha", "INR", 500000);
  }
}
