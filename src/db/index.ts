import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import path from "node:path";
import * as schema from "./schema";

const dbPath = process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "landed.db");

function createDb() {
  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite, { schema });
}

// Next.js dev hot-reload re-evaluates modules; keep one connection per process.
const globalForDb = globalThis as unknown as { __landedDb?: ReturnType<typeof createDb> };

export const db = globalForDb.__landedDb ?? (globalForDb.__landedDb = createDb());
export * as schema from "./schema";
