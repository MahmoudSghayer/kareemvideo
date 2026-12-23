import { rootCertificates, type ConnectionOptions } from "node:tls";

/** `no-verify` and `disable` in the URL are the only ways to turn verification off. */
export function databaseSsl(
  url: string,
  caCertificate: string | null,
): false | ConnectionOptions | undefined {
  const { hostname, searchParams } = new URL(url);
  const mode = searchParams.get("sslmode") ?? searchParams.get("ssl");
  if (mode === "disable" || mode === "false") return false;
  if (mode === "no-verify") return { rejectUnauthorized: false };
  // `?host=` overrides the host in the URL, and may name a Unix socket directory.
  const hosts = (searchParams.get("host") ?? hostname).split(",");
  if (hosts.every(isLocal)) return undefined;
  if (!caCertificate) return { rejectUnauthorized: true };
  return { rejectUnauthorized: true, ca: [...rootCertificates, decodePem(caCertificate)] };
}

const LOCAL_HOSTS = new Set(["", "localhost", "127.0.0.1", "[::1]", "::1"]);
const isLocal = (host: string) => LOCAL_HOSTS.has(host.replace(/:\d+$/, "")) || host.startsWith("/");

function decodePem(value: string): string {
  const pem = value.includes("-----BEGIN")
    ? value.replace(/\\n/g, "\n")
    : Buffer.from(value, "base64").toString("utf8");
  if (!pem.includes("-----BEGIN CERTIFICATE-----")) {
    throw new Error("DATABASE_CA_CERT is not a PEM certificate, or base64 of one");
  }
  return pem;
}

const CERTIFICATE_ERRORS = new Set([
  "CERT_HAS_EXPIRED",
  "CERT_NOT_YET_VALID",
  "CERT_UNTRUSTED",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_GET_ISSUER_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
]);

/** A plain explanation when `error`, or anything that caused it, is a certificate failure. */
export function certificateProblem(error: unknown): string | null {
  for (let depth = 0; error instanceof Error && depth < 4; depth++) {
    const code = "code" in error ? String(error.code) : "";
    if (CERTIFICATE_ERRORS.has(code)) {
      return (
        `The database's TLS certificate could not be verified (${code}). If your provider uses ` +
        "its own certificate authority, set DATABASE_CA_CERT to its certificate (PEM or base64). " +
        "To connect encrypted but unverified instead, add sslmode=no-verify to DATABASE_URL."
      );
    }
    error = error.cause;
  }
  return null;
}
