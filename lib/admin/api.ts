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

// A session that ends never navigates: that would throw away what is typed on the screen.
// The dashboard listens and asks for the code on top of it; nothing listens on the login screens.
const listeners = new Set<() => void>();
let ended = false;
let signIns = 0;

export function onSessionEnded(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** True until signed in again. Don't refresh server data meanwhile: the server would redirect. */
export const sessionHasEnded = (): boolean => ended;

export function sessionRestored(): void {
  ended = false;
  signIns++;
}

/** A successful request of this kind has probably changed something visitors see. */
export function changesPublicContent(method: string, path: string): boolean {
  return method !== "GET" && path.startsWith("/api/admin/") && !/^\/api\/admin\/(auth|uploads)([/?]|$)/.test(path);
}

/** Tells this page load's messages from those of other tabs. */
export const TAB_ID = Math.random().toString(36).slice(2);

/**
 * Tells the other listeners in this browser that something was saved: public pages fetch
 * themselves again (components/ContentSync), and other dashboard tabs note that their history is
 * out of date (components/admin/shell/ReloadOnRestore).
 */
function announceChange(): void {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel("ka-content");
  channel.postMessage(TAB_ID);
  channel.close();
}

/** Collapses calls made close together into one run over all their paths. */
export function createWarmer(request: (path: string) => unknown, delayMs = 1500) {
  const pending = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (paths: string[] = []): void => {
    for (const path of ["/", "/downloads", ...paths]) pending.add(path);
    clearTimeout(timer);
    timer = setTimeout(() => {
      const batch = Array.from(pending);
      pending.clear();
      for (const path of batch) {
        try {
          void Promise.resolve(request(path)).catch(() => {});
        } catch {
          // Warming is a courtesy; a failure changes nothing for the owner.
        }
      }
    }, delayMs);
  };
}

const warmer = createWarmer((path) => fetch(path, { cache: "no-store", credentials: "omit" }));

/**
 * Has the public pages rebuilt now, so no visitor is the one to trigger it after a change.
 * apiFetch calls this itself; call it with extra paths, e.g. a download's own page.
 */
export function warmPublicPages(paths?: string[]): void {
  if (typeof window !== "undefined") warmer(paths);
}

export async function apiFetch<T = unknown>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = "GET", body, signal, keepalive } = options;
  const hasBody = method !== "GET";
  const sentAfter = signIns;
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
  // An abort while the body was arriving is an abort, not a broken answer.
  if (signal?.aborted) throw new DOMException("The request was aborted.", "AbortError");
  try {
    const data = unwrapEnvelope<T>(response.status, payload);
    if (changesPublicContent(method, path)) {
      warmPublicPages();
      announceChange();
    }
    return data;
  } catch (error) {
    // Keyed on the code: a wrong current code or setup token is also a 401.
    // An answer to a request sent before the last sign-in is stale.
    if (isApiError(error) && error.code === "unauthenticated" && sentAfter === signIns) {
      ended = true;
      listeners.forEach((listener) => listener());
    }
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
