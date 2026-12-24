import "server-only";
import { desc, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { listActiveSessions, type AdminSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { certificateProblem } from "@/lib/db/tls";
import { loginAttempts } from "@/lib/db/schema";
import { getSetupToken, getUploadLimits } from "@/lib/env";
import { describeError } from "@/lib/http/describe-error";
import { clientIp, UNKNOWN_ADDRESS } from "@/lib/http/request";
import { checkStorage } from "@/lib/storage/health";
import type { AttemptDTO, HealthDTO, SessionDTO } from "../types";

// Same shapes as the matching GET routes, so client reloads are interchangeable.
export async function loadSessions(current: AdminSession): Promise<SessionDTO[]> {
  return (await listActiveSessions()).map((s) => ({
    id: s.id,
    createdAt: s.createdAt.toISOString(),
    lastSeenAt: s.lastSeenAt.toISOString(),
    ip: s.ip,
    userAgent: s.userAgent,
    current: s.id === current.id,
  }));
}

export async function loadAttempts(): Promise<AttemptDTO[]> {
  const rows = await getDb()
    .select({
      ip: loginAttempts.ip,
      kind: loginAttempts.kind,
      success: loginAttempts.success,
      createdAt: loginAttempts.createdAt,
    })
    .from(loginAttempts)
    .orderBy(desc(loginAttempts.id))
    .limit(50);
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

export async function loadHealth(): Promise<HealthDTO> {
  const database = async () => {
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
  };
  const [db, storage] = await Promise.all([database(), checkStorage()]);
  return {
    db,
    storage,
    setupTokenPresent: getSetupToken() !== null,
    clientAddress: clientIp(await headers()) === UNKNOWN_ADDRESS ? "unknown" : "seen",
    uploadLimits: getUploadLimits(),
  };
}
