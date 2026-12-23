import "./env";
import { openScriptDb } from "@/lib/db/client";
import { runMigrations } from "@/lib/db/migrate";
import { seed } from "@/lib/db/seed";
import { getScriptDatabaseUrl } from "@/lib/env";
import { describeError } from "@/lib/http/describe-error";

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const url = getScriptDatabaseUrl();
  if (!url) {
    if (args.has("--if-configured")) {
      console.log("DATABASE_URL is not set; skipping migrations.");
      return;
    }
    throw new Error("DATABASE_URL is not set");
  }
  await runMigrations(url);
  console.log("Migrations applied.");
  if (!args.has("--seed")) return;
  const { db, close } = openScriptDb(url);
  try {
    console.log((await seed(db)) ? "Seeded default content." : "Already seeded.");
  } finally {
    await close();
  }
}

main().catch((error) => {
  console.error(describeError(error));
  process.exitCode = 1;
});
