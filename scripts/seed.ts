import "./env";
import { openScriptDb } from "@/lib/db/client";
import { seed } from "@/lib/db/seed";
import { getScriptDatabaseUrl } from "@/lib/env";
import { describeError } from "@/lib/http/describe-error";

async function main(): Promise<void> {
  const url = getScriptDatabaseUrl();
  if (!url) throw new Error("DATABASE_URL is not set");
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
