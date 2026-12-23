// The one way client components talk to /api/admin/**.
//
//   const item = await api.post<Item>("/api/admin/items", { title });
//   try { ... } catch (e) { if (isApiError(e) && e.fields) setFieldErrors(e.fields); }

export interface ApiErrorInit {
  status: number;
  code: string;
  message: string;
  fields?: Record<string, string[]>;
  /** Every other property of the server's `error` object. */
  details?: Record<string, unknown>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, string[]>;
  readonly details: Record<string, unknown>;

  constructor(init: ApiErrorInit) {
    super(init.message);
    this.name = "ApiError";
    this.status = init.status;
    this.code = init.code;
    this.fields = init.fields;
    this.details = init.details ?? {};
  }

  get retryAfterSeconds(): number | undefined {
    const value = this.details.retryAfterSeconds;
    return typeof value === "number" ? value : undefined;
  }

  get attemptsRemaining(): number | undefined {
    const value = this.details.attemptsRemaining;
    return typeof value === "number" ? value : undefined;
  }
}

export const isApiError = (error: unknown): error is ApiError => error instanceof ApiError;

export const isAbortError = (error: unknown): boolean =>
  (error as { name?: string } | null)?.name === "AbortError";

export interface ApiOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  /** Lets the request finish after the page is left. */
  keepalive?: boolean;
}

/** Turns a parsed response body into data or a thrown ApiError. */
export function unwrapEnvelope<T>(status: number, payload: unknown): T {
  const envelope = payload as {
    ok?: unknown;
    data?: unknown;
    error?: Record<string, unknown>;
  } | null;
  if (envelope?.ok === true) return envelope.data as T;
  if (envelope?.ok === false && envelope.error) {
    const { code, message, fields, ...details } = envelope.error;
    throw new ApiError({
      status,
      code: typeof code === "string" ? code : "unknown_error",
      message: typeof message === "string" ? message : "Something went wrong.",
      fields: fields as Record<string, string[]> | undefined,
      details,
    });
  }
  throw new ApiError({
    status,
    code: "bad_response",
    message: "The server sent an unexpected answer. Try again.",
  });
}

function redirectToLogin(): void {
  const { pathname, search } = window.location;
  if (pathname === "/admin/login" || pathname === "/admin/setup") return;
  window.location.assign(`/admin/login?next=${encodeURIComponent(pathname + search)}`);
}

export async function apiFetch<T = unknown>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = "GET", body, signal, keepalive } = options;
  const hasBody = method !== "GET";
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      signal,
      keepalive,
      credentials: "same-origin",
      cache: "no-store",
      headers: hasBody ? { "Content-Type": "application/json" } : undefined,
      body: hasBody ? JSON.stringify(body ?? {}) : undefined,
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new ApiError({
      status: 0,
      code: "network_error",
      message: "Could not reach the server. Check your connection and try again.",
    });
  }
  const payload: unknown = await response.json().catch(() => null);
  try {
    return unwrapEnvelope<T>(response.status, payload);
  } catch (error) {
    // Keyed on the code: a wrong current code or setup token is also a 401.
    if (isApiError(error) && error.code === "unauthenticated") redirectToLogin();
    throw error;
  }
}

type Extra = Omit<ApiOptions, "method" | "body">;

export const api = {
  get: <T = unknown>(path: string, extra?: Extra) => apiFetch<T>(path, extra),
  post: <T = unknown>(path: string, body?: unknown, extra?: Extra) =>
    apiFetch<T>(path, { ...extra, method: "POST", body }),
  put: <T = unknown>(path: string, body?: unknown, extra?: Extra) =>
    apiFetch<T>(path, { ...extra, method: "PUT", body }),
  patch: <T = unknown>(path: string, body?: unknown, extra?: Extra) =>
    apiFetch<T>(path, { ...extra, method: "PATCH", body }),
  delete: <T = unknown>(path: string, extra?: Extra) =>
    apiFetch<T>(path, { ...extra, method: "DELETE" }),
};
