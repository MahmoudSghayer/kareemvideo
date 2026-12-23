import { NextResponse } from "next/server";
import { takeRateLimit } from "@/lib/content/rate-limit";
import { readLimitedText } from "@/lib/http/body";
import { clientIp, isSameOrigin } from "@/lib/http/request";
import { social } from "@/lib/site";

export const runtime = "nodejs";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
// Room for every field at its limit, even fully \u-escaped.
const MAX_BODY_BYTES = 64 * 1024;
const MAX_LENGTH = { name: 100, email: 200, type: 100, message: 5000 };

const refuse = (status: number, error: string) =>
  NextResponse.json({ ok: false, error }, { status });

const oneLine = (s: string) => s.replace(/[\r\n\u2028\u2029]+/g, " ");

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function POST(req: Request) {
  if (!isSameOrigin(req.headers, req.headers.get("host"))) {
    return refuse(403, "Please send the form from kareem.video.");
  }
  const raw = await readLimitedText(req, MAX_BODY_BYTES);
  if (raw === null) return refuse(413, "That message is too long.");
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return refuse(400, "Bad request");
  }

  const field = (key: string) => {
    const value = body[key];
    return typeof value === "string" ? value.trim() : "";
  };
  const name = oneLine(field("name"));
  const email = field("email");
  const type = oneLine(field("type"));
  const message = field("message");
  const honeypot = field("company"); // hidden anti-spam field

  // Bot filled the honeypot — pretend success, send nothing.
  if (honeypot) return NextResponse.json({ ok: true });

  const tooLong = Object.entries({ name, email, type, message }).some(
    ([key, value]) => value.length > MAX_LENGTH[key as keyof typeof MAX_LENGTH],
  );
  if (tooLong || !name || !message || !EMAIL_RE.test(email)) {
    return NextResponse.json({ ok: false, error: "Please fill in all fields correctly." }, { status: 400 });
  }

  const rate = await takeRateLimit("contact", clientIp(req.headers), {
    limit: 5,
    windowSeconds: 10 * 60,
    globalLimit: 60,
    globalWindowSeconds: 60 * 60,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many messages just now. Please try again later, or email me directly." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ ok: false, error: "Email service not configured." }, { status: 500 });
  }

  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#111">
      <h2 style="margin:0 0 12px">New project brief — kareem.video</h2>
      <p><strong>Name:</strong> ${escapeHtml(name)}</p>
      <p><strong>Email:</strong> ${escapeHtml(email)}</p>
      <p><strong>Project type:</strong> ${escapeHtml(type || "—")}</p>
      <p><strong>Brief:</strong></p>
      <p style="white-space:pre-wrap;border-left:3px solid #FF6A2C;padding-left:12px">${escapeHtml(message)}</p>
      <hr style="border:none;border-top:1px solid #eee;margin:18px 0" />
      <p style="font-size:12px;color:#888">Sent from the contact form at kareem.video · reply to answer ${escapeHtml(name)} directly.</p>
    </div>`;

  const text =
    `New project brief — kareem.video\n\n` +
    `Name: ${name}\nEmail: ${email}\nProject type: ${type || "—"}\n\nBrief:\n${message}\n`;

  const subject = `New brief — ${name}${type ? ` (${type})` : ""}`;
  const sendFrom = (from: string) =>
    fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [social.inbox], reply_to: email, subject, html, text }),
    });

  try {
    // Preferred: branded sender on the verified domain.
    let res = await sendFrom("Kareem.video <contact@kareem.video>");
    // Fallback until the domain finishes verifying — Resend's shared sender can
    // still deliver to the account's own inbox, so briefs never get lost.
    if (!res.ok) {
      const firstDetail = await res.text().catch(() => "");
      console.warn("Resend primary send failed, falling back", res.status, firstDetail);
      res = await sendFrom("Kareem.video Contact <onboarding@resend.dev>");
    }

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error("Resend error", res.status, detail);
      return NextResponse.json({ ok: false, error: "Could not send right now. Please email me directly." }, { status: 502 });
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("Contact route error", e);
    return NextResponse.json({ ok: false, error: "Could not send right now. Please email me directly." }, { status: 500 });
  }
}
