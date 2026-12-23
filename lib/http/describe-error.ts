import { certificateProblem } from "@/lib/db/tls";

/**
 * Loggable form of an error. Database errors carry query parameters and row values (which
 * include PIN and token hashes), so parameters and server `detail` are never included.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return "Non-Error thrown";
  const certificate = certificateProblem(error);
  if (certificate) return certificate;
  if ("query" in error && "params" in error) {
    return `Database query failed (${describeError(error.cause)}) in: ${String(error.query)}`;
  }
  const code = "code" in error ? ` [${String(error.code)}]` : "";
  const stack = error.stack?.split("\n").filter((line) => line.startsWith("    at ")) ?? [];
  return [`${error.name}: ${error.message}${code}`, ...stack.slice(0, 8)].join("\n");
}
