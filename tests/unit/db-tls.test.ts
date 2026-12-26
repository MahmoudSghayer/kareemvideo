// A stand-in Postgres server with a self-signed certificate. 127.0.0.2 is loopback, but to the
// client it is not a "local" host, so it is treated like any server on the network.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import tls from "node:tls";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { connectionOptions } from "@/lib/db/client";
import { runMigrations } from "@/lib/db/migrate";
import { describeError } from "@/lib/http/describe-error";

const PASSWORD = "hunter2-secret";
let pem = "";
let server: net.Server;
let port = 0;
let received: string[] = [];

beforeAll(async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ka-tls-"));
  const [key, cert] = [path.join(dir, "k.pem"), path.join(dir, "c.pem")];
  execFileSync(
    "openssl",
    ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=db.test"]
      .concat(["-addext", "subjectAltName=IP:127.0.0.2", "-keyout", key, "-out", cert]),
    { stdio: "ignore" },
  );
  pem = readFileSync(cert, "utf8");
  server = net.createServer((raw) => {
    raw.on("error", () => {});
    raw.once("data", () => {
      raw.write("S");
      const socket = new tls.TLSSocket(raw, { isServer: true, key: readFileSync(key), cert: pem });
      socket.on("error", () => {});
      socket.once("data", () => {
        const askForPassword = Buffer.from([82, 0, 0, 0, 8, 0, 0, 0, 3]);
        socket.write(askForPassword);
        socket.once("data", (message) => {
          received.push(message.subarray(5, -1).toString());
          socket.destroy();
        });
      });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.2", resolve));
  port = (server.address() as net.AddressInfo).port;
});
afterAll(() => {
  server.close();
});
afterEach(() => {
  vi.unstubAllEnvs();
  received = [];
});

const url = (query = "") => `postgres://ka:${PASSWORD}@127.0.0.2:${port}/x${query}`;

async function connect(target: string): Promise<unknown> {
  const sql = postgres(target, { ...connectionOptions(target), max: 1, connect_timeout: 3 });
  try {
    await sql`select 1`;
    return null;
  } catch (error) {
    return error;
  } finally {
    await sql.end({ timeout: 1 });
  }
}

describe("database TLS", () => {
  it.each(["", "?sslmode=require", "?ssl=true", "?sslmode=prefer", "?sslmode=verify-full"])(
    "does not send the password to an unverified server (%s)",
    async (query) => {
      const error = await connect(url(query));
      expect(received).toEqual([]);
      expect((error as { code?: string }).code).toBe("DEPTH_ZERO_SELF_SIGNED_CERT");
    },
  );

  it("trusts a provider's own authority from DATABASE_CA_CERT, as PEM or base64", async () => {
    for (const value of [pem, Buffer.from(pem).toString("base64"), pem.replace(/\n/g, "\\n")]) {
      received = [];
      vi.stubEnv("DATABASE_CA_CERT", value);
      await connect(url("?sslmode=require"));
      expect(received[0]).toBe(PASSWORD); // the driver retries a dropped socket
    }
  });

  it("skips verification only for sslmode=no-verify", async () => {
    await connect(url("?sslmode=no-verify"));
    expect(received[0]).toBe(PASSWORD); // the driver retries a dropped socket
  });

  it("keeps disable and local hosts as they were", () => {
    expect(connectionOptions("postgres://u:p@db.example.com/x?sslmode=disable").ssl).toBe(false);
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
      expect(connectionOptions(`postgres://u:p@${host}/x`).ssl).toBeUndefined();
    }
    // `?host=` overrides the authority, so it decides what counts as local.
    expect(connectionOptions("postgres://u:p@localhost/x?host=db.example.com").ssl).toMatchObject({
      rejectUnauthorized: true,
    });
  });

  it("says in plain words what failed and how to get past it, without secrets", async () => {
    const errors = [await connect(url()), await runMigrations(url()).catch((e: unknown) => e)];
    for (const error of errors) {
      const message = describeError(error).split("\n")[0]!;
      expect(message).toContain("TLS certificate could not be verified");
      expect(message).toContain("DATABASE_CA_CERT");
      expect(message).toContain("sslmode=no-verify");
      expect(message).not.toContain(PASSWORD);
    }
    expect(received).toEqual([]);
  });
});

describe("database client", () => {
  it("never pipelines, which Supabase's transaction pooler cannot take", () => {
    expect(connectionOptions("postgres://u:p@db.example.com/x").max_pipeline).toBe(1);
  });
});
