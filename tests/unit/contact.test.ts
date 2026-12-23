import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/contact/route";

const sent: { subject: string }[] = [];

beforeAll(() => {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response("{}");
  });
});
beforeEach(() => {
  sent.length = 0;
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const brief = { name: "Layla", email: "layla@example.test", type: "Reel", message: "Hello" };

async function post(body: BodyInit, headers: Record<string, string> = {}) {
  const response = await POST(
    new Request("http://localhost/api/contact", {
      method: "POST",
      headers: { host: "localhost", origin: "http://localhost", ...headers },
      body,
      duplex: "half",
    } as RequestInit),
  );
  return { status: response.status, json: await response.json() };
}
const json = (value: unknown, headers?: Record<string, string>) =>
  post(JSON.stringify(value), headers);

describe("contact form", () => {
  it("sends a brief", async () => {
    expect(await json(brief)).toEqual({ status: 200, json: { ok: true } });
    expect(sent).toHaveLength(1);
  });

  it.each(["null", "[]", '"text"', "7", "{"])("answers 400 to the body %s", async (body) => {
    expect(await post(body)).toEqual({ status: 400, json: { ok: false, error: "Bad request" } });
  });

  it("answers 400 rather than throwing on a field that is not text", async () => {
    expect((await json({ ...brief, name: { toString: 1 } })).status).toBe(400);
  });

  it.each([
    ["name", 101],
    ["email", 201],
    ["type", 101],
    ["message", 5001],
  ])("refuses a %s of %i characters", async (field, length) => {
    const value = field === "email" ? `${"a".repeat(length - 8)}@ex.test` : "a".repeat(length);
    const result = await json({ ...brief, [field]: value });
    expect(result.status).toBe(400);
    expect(result.json.error).toBe("Please fill in all fields correctly.");
    expect(sent).toEqual([]);
  });

  it("accepts fields at their limits", async () => {
    const long = { ...brief, name: "ن".repeat(100), message: "م".repeat(5000) };
    expect((await json(long)).status).toBe(200);
  });

  it("keeps line breaks out of the subject", async () => {
    await json({ ...brief, name: "Eve\r\nBcc: x@y.test", type: "a\u2028b" });
    expect(sent[0]!.subject).toBe("New brief — Eve Bcc: x@y.test (a b)");
  });

  it("refuses another origin", async () => {
    for (const origin of ["https://evil.test", "null"]) {
      expect((await json(brief, { origin })).status).toBe(403);
    }
    expect(sent).toEqual([]);
  });

  it("refuses an announced oversize body before reading it", async () => {
    let pulled = 0;
    const body = new ReadableStream({
      pull(controller) {
        if (++pulled > 1000) controller.close();
        else controller.enqueue(new Uint8Array(1024));
      },
    });
    expect((await post(body, { "content-length": String(10 ** 9) })).status).toBe(413);
    expect(pulled).toBeLessThanOrEqual(1);
  });

  it("stops reading an unannounced body at the limit", async () => {
    let pulled = 0;
    const body = new ReadableStream({
      pull(controller) {
        if (++pulled > 1000) controller.close();
        else controller.enqueue(new Uint8Array(1024));
      },
    });
    expect((await post(body)).status).toBe(413);
    expect(pulled).toBeLessThan(100);
  });

  it("still swallows the honeypot", async () => {
    expect(await json({ ...brief, company: "spam" })).toEqual({ status: 200, json: { ok: true } });
    expect(sent).toEqual([]);
  });
});
