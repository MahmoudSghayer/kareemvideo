import { z } from "zod";
import { clearSessionCookie } from "@/lib/auth/cookies";
import { revokeSession } from "@/lib/auth/session";
import { adminRoute, HttpError, ok } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const DELETE = adminRoute<{ id: string }>(async (req, { params, session }) => {
  const id = z.uuid().safeParse(params.id);
  if (!id.success || (await revokeSession(id.data)) === 0) {
    throw new HttpError(404, "not_found", "No such session.");
  }
  const response = ok({});
  if (id.data === session.id) clearSessionCookie(req, response);
  return response;
});
