import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { certificateProblem } from "@/lib/db/tls";
import { getSetupToken, getUploadLimits } from "@/lib/env";
import { adminRoute } from "@/lib/http/admin-route";
import { describeError } from "@/lib/http/describe-error";
import { clientIp, UNKNOWN_ADDRESS } from "@/lib/http/request";
import { checkStorage } from "@/lib/storage/health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function checkDatabase(): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const started = performance.now();
  let ok = true;
  let problem: string | undefined;
  try {
    await getDb().execute(sql`select 1`);
  } catch (error) {
    ok = false;
    problem = certificateProblem(error) ?? undefined;
    console.error("[health]", describeError(error));
  }
  return { ok, latencyMs: Math.round(performance.now() - started), error: problem };
}

export const GET = adminRoute(async (req) => {
  const [db, storage] = await Promise.all([checkDatabase(), checkStorage()]);
  return {
    db,
    storage,
    setupTokenPresent: getSetupToken() !== null,
    clientAddress: clientIp(req.headers) === UNKNOWN_ADDRESS ? "unknown" : "seen",
    uploadLimits: getUploadLimits(),
  };
});
