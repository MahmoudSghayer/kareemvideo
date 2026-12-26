// Reads only, against the local DATABASE_URL. The client connects through a relay that counts the
// queries on the wire: pg_stat_activity shows only the one running, never those queued behind it.
import net from "node:net";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@/lib/db/client";

const baseUrl = process.env.DATABASE_URL;
const enabled = Boolean(baseUrl && ["localhost", "127.0.0.1"].includes(new URL(baseUrl).hostname));

const wire = { connections: 0, mostInFlight: 0 };

/** A query ends in Sync ("S") or is one Query ("Q") message; the server answers each with "Z". */
function relay(port: number, host: string) {
  return net.createServer((client) => {
    const server = net.connect(port, host);
    wire.connections++;
    let inFlight = 0;
    let started = false;
    let sent = Buffer.alloc(0);
    let received = Buffer.alloc(0);
    client.on("data", (data) => {
      sent = Buffer.concat([sent, data]);
      // The first message, the startup one, has no type byte.
      if (!started && sent.length >= 4 && sent.length >= sent.readInt32BE(0)) {
        sent = sent.subarray(sent.readInt32BE(0));
        started = true;
      }
      while (started && sent.length >= 5 && sent.length > sent.readInt32BE(1)) {
        const type = String.fromCharCode(sent[0]);
        if (type === "S" || type === "Q") wire.mostInFlight = Math.max(wire.mostInFlight, ++inFlight);
        sent = sent.subarray(1 + sent.readInt32BE(1));
      }
      server.write(data);
    });
    server.on("data", (data) => {
      received = Buffer.concat([received, data]);
      while (received.length >= 5 && received.length > received.readInt32BE(1)) {
        // The "Z" that ends the sign-in answers no query.
        if (received[0] === "Z".charCodeAt(0) && inFlight > 0) inFlight--;
        received = received.subarray(1 + received.readInt32BE(1));
      }
      client.write(data);
    });
    client.on("error", () => server.destroy());
    server.on("error", () => client.destroy());
    client.on("close", () => server.destroy());
    server.on("close", () => client.destroy());
  });
}

describe.skipIf(!enabled)("many queries at once", () => {
  let counter: net.Server;

  beforeAll(async () => {
    const url = new URL(baseUrl as string);
    counter = relay(Number(url.port || 5432), url.hostname);
    await new Promise<void>((resolve) => counter.listen(0, "127.0.0.1", resolve));
    url.host = `127.0.0.1:${(counter.address() as net.AddressInfo).port}`;
    vi.stubEnv("DATABASE_URL", url.toString());
  });

  afterAll(async () => {
    await closeDb();
    await new Promise((resolve) => counter.close(resolve));
    vi.unstubAllEnvs();
  });

  it("all complete, each with its own answer, one at a time on each connection", async () => {
    const db = getDb();
    const own = Array.from({ length: 40 }, (_, i) => i);
    const [answers, inTransaction] = await Promise.all([
      Promise.all(own.map((i) => db.execute(sql`select ${i}::int as n, pg_sleep(0.01)`))),
      db.transaction(async (tx) => {
        const values: unknown[] = [];
        for (const i of [100, 101, 102]) {
          const [row] = await tx.execute(sql`select ${i}::int as n`);
          values.push(row.n);
        }
        return values;
      }),
    ]);
    expect(answers.map(([row]) => row.n)).toEqual(own);
    expect(inTransaction).toEqual([100, 101, 102]);
    expect(wire).toEqual({ connections: 5, mostInFlight: 1 });
  });
});
