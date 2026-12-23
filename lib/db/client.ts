import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getDatabaseUrl } from "@/lib/env";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export class DbNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL is not set");
    this.name = "DbNotConfiguredError";
  }
}

const LOCAL_HOSTS = new Set(["", "localhost", "127.0.0.1", "[::1]"]);

export function connectionOptions(url: string): postgres.Options<Record<string, never>> {
  const options: postgres.Options<Record<string, never>> = {
    prepare: false,
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {},
  };
  const parsed = new URL(url);
  const urlDecides = parsed.searchParams.has("sslmode") || parsed.searchParams.has("ssl");
  // An explicit `ssl` option would override the URL, so only set it when the URL is silent.
  if (!urlDecides && !LOCAL_HOSTS.has(parsed.hostname)) options.ssl = "require";
  return options;
}

/** A separate single-connection client for migrate and seed, on whichever URL they need. */
export function openScriptDb(url: string): { db: Db; close: () => Promise<void> } {
  const sql = postgres(url, { ...connectionOptions(url), max: 1 });
  return { db: drizzle(sql, { schema }), close: () => sql.end({ timeout: 5 }) };
}

interface Cache {
  url: string;
  sql: postgres.Sql;
  db: Db;
}

const globalCache = globalThis as typeof globalThis & { __kaDb?: Cache };

export function getDb(): Db {
  const url = getDatabaseUrl();
  if (!url) throw new DbNotConfiguredError();
  if (globalCache.__kaDb?.url !== url) {
    const sql = postgres(url, connectionOptions(url));
    globalCache.__kaDb = { url, sql, db: drizzle(sql, { schema }) };
  }
  return globalCache.__kaDb.db;
}

export async function closeDb(): Promise<void> {
  const cache = globalCache.__kaDb;
  globalCache.__kaDb = undefined;
  await cache?.sql.end({ timeout: 5 });
}
