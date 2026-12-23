import "server-only";
import path from "node:path";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { openScriptDb } from "./client";

export async function runMigrations(url: string): Promise<void> {
  const { db, close } = openScriptDb(url);
  try {
    await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  } finally {
    await close();
  }
}
