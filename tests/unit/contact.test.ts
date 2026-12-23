import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/contact/route";
import { social } from "@/lib/site";

const site = vi.hoisted(() => ({ email: "owner@example.test", full: false }));
vi.mock("@/lib/content/rate-limit", () => ({
  takeRateLimit: async () => ({ allowed: !site.full, retryAfterSeconds: site.full ? 60 : 0 }),
}));
vi.mock("@/lib/content/public", () => ({
  getPublicSettings: async () => ({ social: { email: site.email } }),
}));

const sent: { subject: string; to: string[] }[] = [];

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

  const invalid = "Please fill in all fields correctly.";

  it.each([
    ["name", { name: " " }],
    ["email", { email: "layla" }],
    ["type", { type: "a".repeat(101) }],
    ["message", { message: "" }],
    ["name", { name: "", email: "no", message: "" }],
    ["email", { email: "no", type: "a".repeat(101), message: "" }],
    ["type", { type: "a".repeat(101), message: "" }],
  ])("names %s as the first field at fault", async (field, change) => {
    expect(await json({ ...brief, ...change })).toEqual({
      status: 400,
      json: { ok: false, error: invalid, field },
    });
    expect(sent).toEqual([]);
  });

  it("answers the honeypot the same way when the fields are wrong too", async () => {
    expect(await json({ name: "", company: "spam" })).toEqual({ status: 200, json: { ok: true } });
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

describe("contact recipient", () => {
  afterEach(() => {
    vi.stubEnv("CONTACT_INBOX", "");
    vi.restoreAllMocks();
  });

  const recipients = async () => {
    sent.length = 0;
    expect((await json(brief)).status).toBe(200);
    return sent.flatMap((mail) => mail.to);
  };

  it("uses CONTACT_INBOX when it is an address", async () => {
    vi.stubEnv("CONTACT_INBOX", " studio@example.test ");
    expect(await recipients()).toEqual(["studio@example.test"]);
  });

  it.each(["", "   "])("uses the built-in inbox, quietly, when it is %j", async (value) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("CONTACT_INBOX", value);
    expect(await recipients()).toEqual([social.inbox]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("uses the built-in inbox when it is malformed, warning once without the value", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const value of ["not-an-address", "a@example.test,b@example.test", "A <a@b.test>"]) {
      vi.stubEnv("CONTACT_INBOX", value);
      expect(await recipients()).toEqual([social.inbox]);
    }
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = warn.mock.calls.flat().join(" ");
    expect(logged).toContain("CONTACT_INBOX");
    expect(logged).not.toContain("not-an-address");
  });

  it("logs a refused send without any address in it", async () => {
    vi.stubEnv("CONTACT_INBOX", "studio@example.test");
    const logs = [
      vi.spyOn(console, "warn").mockImplementation(() => {}),
      vi.spyOn(console, "error").mockImplementation(() => {}),
    ];
    const refusal = `{"message":"You can only send to your own address (${social.inbox}), not studio@example.test."}`;
    const deliver = globalThis.fetch;
    vi.stubGlobal("fetch", async () => new Response(refusal, { status: 403 }));
    const result = await json(brief);
    vi.stubGlobal("fetch", deliver);
    const logged = logs.flatMap((log) => log.mock.calls.flat()).join(" ");
    expect(logged).toContain("You can only send");
    expect(logged).not.toContain("@");
    expect(JSON.stringify(result)).not.toContain("@");
  });
});

describe("contact errors and the public address", () => {
  afterEach(() => {
    site.email = "owner@example.test";
    site.full = false;
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response("{}");
    });
    vi.restoreAllMocks();
  });
  const failures = [
    [502, async () => new Response("no", { status: 422 })],
    [500, async () => Promise.reject(new Error("offline"))],
  ] as const;

  it.each(failures)("answers %i according to whether there is an address", async (status, send) => {
    vi.stubGlobal("fetch", send);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await json(brief)).toEqual({
      status,
      json: { ok: false, error: "Could not send right now. Please email me directly." },
    });
    site.email = "";
    expect(await json(brief)).toEqual({
      status,
      json: { ok: false, error: "Could not send right now. Please try again later." },
    });
  });

  it("does the same when there have been too many messages", async () => {
    site.full = true;
    expect(await json(brief)).toEqual({
      status: 429,
      json: { ok: false, error: "Too many messages just now. Please try again later, or email me directly." },
    });
    site.email = "";
    expect((await json(brief)).json.error).toBe("Too many messages just now. Please try again later.");
  });
});
