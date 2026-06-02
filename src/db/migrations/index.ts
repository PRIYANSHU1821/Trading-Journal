import type Database from "better-sqlite3";
import { apply001FullSchema } from "./001_full_schema";
import { apply002SeedDefaultAccount } from "./002_seed_default_account";
import { apply003IndiaAccountProfiles } from "./003_india_account_profiles";

export interface Migration {
  version: number;
  name: string;
  up: (db: Database.Database) => void;
}

export const migrations: Migration[] = [
  {
    version: 1,
    name: "full_trading_journal_schema",
    up: apply001FullSchema
  },
  {
    version: 2,
    name: "seed_default_account",
    up: apply002SeedDefaultAccount
  },
  {
    version: 3,
    name: "india_account_profiles",
    up: apply003IndiaAccountProfiles
  }
];
