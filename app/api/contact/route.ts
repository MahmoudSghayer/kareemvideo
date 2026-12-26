import { NextResponse } from "next/server";
import { getPublicSettings } from "@/lib/content/public";
import { takeRateLimit } from "@/lib/content/rate-limit";
import { readLimitedText } from "@/lib/http/body";
import { clientIp, isSameOrigin } from "@/lib/http/request";
import { social } from "@/lib/site";

export const runtime = "nodejs";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ONE_ADDRESS_RE = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;
// Room for every field at its limit, even fully \u-escaped.
const MAX_BODY_BYTES = 64 * 1024;
const MAX_LENGTH = { name: 100, email: 200, type: 100, message: 5000 };

const refuse = (status: number, error: string) =>
  NextResponse.json({ ok: false, error }, { status });

/** A visitor is only sent to email while the site shows an address to write to. */
async function orEmailMe(status: number, lead: string, direct: string, later: string) {
  const { social } = await getPublicSettings();
  return refuse(status, `${lead} ${social.email ? direct : later}`);
}

const couldNotSend = (status: number) =>
  orEmailMe(status, "Could not send right now.", "Please email me directly.", "Please try again later.");

const oneLine = (s: string) => s.replace(/[\r\n\u2028\u2029]+/g, " ");

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Mail service errors can quote the recipient, which does not belong in a log.
const withoutAddresses = (s: string) => s.replace(/[^\s"'()<>,;:]+@[^\s"'()<>,;:]+/g, "[address]");

let warned = false;
/**
 * Not the address shown on the site: until the sending domain is verified, the fallback sender
 * reaches only the mail account's own address, which is what these two settings are for.
 */
function inbox(): string {
  const set = process.env.CONTACT_INBOX?.trim();
  if (!set) return social.inbox;
  if (ONE_ADDRESS_RE.test(set)) return set;
  if (!warned) console.warn("CONTACT_INBOX is not a single email address; using the built-in inbox.");
  warned = true;
  return social.inbox;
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

  // In the order the form shows them; the first one at fault is named.
  const valid = {
    name: name !== "" && name.length <= MAX_LENGTH.name,
    email: EMAIL_RE.test(email) && email.length <= MAX_LENGTH.email,
    type: type.length <= MAX_LENGTH.type,
    message: message !== "" && message.length <= MAX_LENGTH.message,
  };
  const invalid = Object.entries(valid).find(([, ok]) => !ok)?.[0];
  if (invalid) {
    return NextResponse.json(
      { ok: false, error: "Please fill in all fields correctly.", field: invalid },
      { status: 400 },
    );
  }

  const rate = await takeRateLimit("contact", clientIp(req.headers), {
    limit: 5,
    windowSeconds: 10 * 60,
    globalLimit: 60,
    globalWindowSeconds: 60 * 60,
  });
  if (!rate.allowed) {
    const refused = await orEmailMe(
      429,
      "Too many messages just now.",
      "Please try again later, or email me directly.",
      "Please try again later.",
    );
    refused.headers.set("Retry-After", String(rate.retryAfterSeconds));
    return refused;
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
      body: JSON.stringify({ from, to: [inbox()], reply_to: email, subject, html, text }),
    });

  try {
    // Preferred: branded sender on the verified domain.
    let res = await sendFrom("Kareem.video <contact@kareem.video>");
    // Fallback until the domain finishes verifying — Resend's shared sender can
    // still deliver to the account's own inbox, so briefs never get lost.
    if (!res.ok) {
      const firstDetail = await res.text().catch(() => "");
      console.warn("Resend primary send failed, falling back", res.status, withoutAddresses(firstDetail));
      res = await sendFrom("Kareem.video Contact <onboarding@resend.dev>");
    }

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error("Resend error", res.status, withoutAddresses(detail));
      return couldNotSend(502);
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("Contact route error", withoutAddresses(String(e)));
    return couldNotSend(500);
  }
}
