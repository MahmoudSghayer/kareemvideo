import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type z } from "zod";
import { readSessionToken } from "@/lib/auth/cookies";
import { findSession, type AdminSession } from "@/lib/auth/session";
import { runDeferredCleanup } from "@/lib/content/admin/housekeeping";
import { DbNotConfiguredError } from "@/lib/db/client";
import { isDbConfigured } from "@/lib/env";
import { StorageNotConfiguredError } from "@/lib/storage/errors";
import { readLimitedText } from "./body";
import { describeError } from "./describe-error";
import { HttpError } from "./errors";
import { isSameOrigin } from "./request";

export { HttpError };

const MAX_BODY_BYTES = 1024 * 1024;

export interface PublicRouteContext<P> {
  params: P;
}

export interface AdminRouteContext<P> extends PublicRouteContext<P> {
  session: AdminSession;
}

type RouteHandler<P> = (req: NextRequest, context: { params: P }) => Promise<Response>;

export function ok<T>(data: T): NextResponse {
  return NextResponse.json({ ok: true, data: data ?? {} });
}

function errorResponse(error: HttpError): NextResponse {
  return NextResponse.json(
    {
      ok: false,
      error: {
        ...error.options.details,
        code: error.code,
        message: error.message,
        ...(error.options.fields ? { fields: error.options.fields } : {}),
      },
    },
    { status: error.status, headers: error.options.headers },
  );
}

function fieldErrors(error: ZodError): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_";
    (fields[key] ??= []).push(issue.message);
  }
  return fields;
}

function toHttpError(error: unknown): HttpError {
  if (error instanceof HttpError) return error;
  if (error instanceof ZodError) {
    return new HttpError(400, "validation_error", "Check the highlighted fields.", {
      fields: fieldErrors(error),
    });
  }
  if (error instanceof DbNotConfiguredError) {
    return new HttpError(503, "db_not_configured", "The database is not configured.");
  }
  if (error instanceof StorageNotConfiguredError) {
    return new HttpError(503, "storage_not_configured", "File storage is not configured.");
  }
  console.error("[admin-api]", describeError(error));
  return new HttpError(500, "internal_error", "Something went wrong on the server.");
}

/** Next.js signals redirects, not-found and dynamic rendering with thrown errors. */
function isFrameworkSignal(error: unknown): boolean {
  const digest = (error as { digest?: unknown } | null)?.digest;
  return (
    typeof digest === "string" &&
    (digest.startsWith("NEXT_") || digest === "DYNAMIC_SERVER_USAGE")
  );
}

function wrap<P>(
  requireDb: boolean,
  handler: (req: NextRequest, context: { params: P }) => Promise<unknown>,
): RouteHandler<P> {
  return async (req, context) => {
    let response: Response;
    try {
      if (requireDb && !isDbConfigured()) throw new DbNotConfiguredError();
      if (req.method !== "GET" && req.method !== "HEAD") {
        if (!isSameOrigin(req.headers, req.headers.get("host"))) {
          throw new HttpError(403, "bad_origin", "Cross-origin request refused.");
        }
      }
      const result = await handler(req, context);
      response = result instanceof Response ? result : ok(result);
    } catch (error) {
      if (isFrameworkSignal(error)) throw error;
      response = errorResponse(toHttpError(error));
    }
    response.headers.set("Cache-Control", "no-store");
    return response;
  };
}

/** For the unauthenticated auth endpoints. Route files must also export `dynamic = "force-dynamic"`. */
export function publicAdminRoute<P = Record<string, string>>(
  handler: (req: NextRequest, context: PublicRouteContext<P>) => Promise<unknown>,
  { requireDb = true }: { requireDb?: boolean } = {},
): RouteHandler<P> {
  return wrap<P>(requireDb, handler);
}

/** For every other `/api/admin/**` handler. Route files must also export `dynamic = "force-dynamic"`. */
export function adminRoute<P = Record<string, string>>(
  handler: (req: NextRequest, context: AdminRouteContext<P>) => Promise<unknown>,
): RouteHandler<P> {
  return wrap<P>(true, async (req, context) => {
    const token = readSessionToken(req);
    const session = token ? await findSession(token) : null;
    if (!session) throw new HttpError(401, "unauthenticated", "Sign in to continue.");
    // Here rather than in a layout, which does not run again on client-side navigation.
    await runDeferredCleanup();
    return handler(req, { params: context?.params, session });
  });
}

export async function parseJson<S extends z.ZodType>(
  req: NextRequest,
  schema: S,
): Promise<z.output<S>> {
  const tooLarge = () => new HttpError(413, "body_too_large", "The request is too large.");
  const text = await readLimitedText(req, MAX_BODY_BYTES);
  if (text === null) throw tooLarge();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, "invalid_json", "The request body is not valid JSON.");
  }
  return schema.parse(body);
}
