import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { getSetupToken, getUploadLimits } from "@/lib/env";
import { adminRoute } from "@/lib/http/admin-route";
import { describeError } from "@/lib/http/describe-error";
import { checkStorage } from "@/lib/storage/health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function checkDatabase(): Promise<{ ok: boolean; latencyMs: number }> {
  const started = performance.now();
  let ok = true;
  try {
    await getDb().execute(sql`select 1`);
  } catch (error) {
    ok = false;
    console.error("[health]", describeError(error));
  }
  return { ok, latencyMs: Math.round(performance.now() - started) };
}

export const GET = adminRoute(async () => {
  const [db, storage] = await Promise.all([checkDatabase(), checkStorage()]);
  return {
    db,
    storage,
    setupTokenPresent: getSetupToken() !== null,
    uploadLimits: getUploadLimits(),
  };
});
