import "./env";
import { openScriptDb } from "@/lib/db/client";
import { runMigrations } from "@/lib/db/migrate";
import { seed } from "@/lib/db/seed";
import { getScriptDatabaseUrl } from "@/lib/env";
import { describeError } from "@/lib/http/describe-error";

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  // Preview builds usually hold the production DATABASE_URL, and their code is not merged yet.
  const target = process.env.VERCEL_ENV;
  if (target && target !== "production" && process.env.MIGRATE_ON_PREVIEW !== "1") {
    console.log(
      `VERCEL_ENV is "${target}": skipping migrations and seed. Set MIGRATE_ON_PREVIEW=1 to run them.`,
    );
    return;
  }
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
