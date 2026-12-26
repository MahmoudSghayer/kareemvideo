"use client";

import { useEffect, useRef, useState } from "react";
import { useLang } from "@/providers/LangProvider";
import { Reveal } from "@/components/util/Reveal";
import { SectionTag } from "@/components/util/SectionTag";
import { SplitHeading } from "@/components/util/SplitHeading";
import type { SiteSettings } from "@/lib/content/types";
import type { I18nKey } from "@/lib/i18n";

// The limits app/api/contact enforces.
const MAX_LENGTH = { name: 100, email: 200, message: 5000 };
const COUNT_FROM = MAX_LENGTH.message * 0.9;
const FIELD_LABELS: Record<string, I18nKey> = {
  name: "form_name",
  email: "form_email",
  type: "form_type",
  message: "form_msg",
};
// The value is what the owner's email says, so it stays English whatever the visitor reads.
const PROJECT_TYPES: [value: string, label: I18nKey][] = [
  ["Commercial / Brand Film", "form_opt_commercial"],
  ["Short-Form / Reels", "form_opt_short"],
  ["YouTube / Long-Form", "form_opt_youtube"],
  ["Color Grading", "form_opt_grading"],
  ["Motion Graphics", "form_opt_motion"],
  ["AI Video Campaign", "form_opt_ai"],
  ["Other", "form_opt_other"],
];
type Failure = { key: I18nKey; fields?: string[] };
// With no address on the site, an error must not send the visitor looking for one.
const WITHOUT_EMAIL: Partial<Record<I18nKey, I18nKey>> = {
  form_err_send: "form_err_send_noemail",
  form_err_rate: "form_err_rate_noemail",
};

const mono = { fontFamily: "var(--font-mono), monospace" } as const;
const anton = "var(--font-anton), sans-serif";

const SOCIALS = [
  ["behance", "Behance"],
  ["instagram", "Instagram"],
  ["tiktok", "TikTok"],
  ["linkedin", "LinkedIn"],
] as const;

export function Contact({
  social,
  sectionNumber = "07",
  available,
}: {
  social: SiteSettings["social"];
  available: boolean;
  sectionNumber?: string;
}) {
  const links = SOCIALS.filter(([key]) => social[key]);
  // With nothing to set beside it, the form takes the middle of the page.
  const alone = !social.email && !social.whatsapp && !links.length;
  const { t } = useLang();
  const formRef = useRef<HTMLFormElement | null>(null);
  // Held as keys, so what is on screen follows the language toggle.
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [length, setLength] = useState(0);
  const [atFault, setAtFault] = useState<string[]>([]);
  // "focus": the sender's place was about to vanish with the button, so it moves to the message,
  // which is then read once by being focused. "say": they have gone elsewhere; only announce it.
  const [sent, setSent] = useState<"focus" | "say" | null>(null);
  const doneRef = useRef<HTMLDivElement | null>(null);
  const busy = useRef(false);

  // After the message and aria-invalid are in the page, so both are read on arrival.
  useEffect(() => {
    const first = failure?.fields?.[0];
    if (!first) return;
    setAtFault(failure.fields ?? []);
    formRef.current?.querySelector<HTMLElement>(`[name=${first}]`)?.focus();
  }, [failure]);

  useEffect(() => {
    // No scrolling: it stands where the button was, and someone who scrolled on is left there.
    if (sent === "focus") doneRef.current?.focus({ preventScroll: true });
  }, [sent]);

  const fault = (name: string) =>
    atFault.includes(name) ? ({ "aria-invalid": true, "aria-describedby": "contact-error" } as const) : {};

  // initForm() — focus/blur border, required + email regex validation, success state.
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    // The browser's own bubble speaks its own language; without JavaScript it still applies.
    form.noValidate = true;

    const btn = form.querySelector<HTMLButtonElement>("button[type=submit]");

    const onSubmit = async (e: SubmitEvent) => {
      e.preventDefault();
      if (busy.current) return;
      setFailure(null);
      setAtFault([]);
      const invalid: string[] = [];
      const name = form.querySelector<HTMLInputElement>("[name=name]");
      const email = form.querySelector<HTMLInputElement>("[name=email]");
      const type = form.querySelector<HTMLSelectElement>("[name=type]");
      const msg = form.querySelector<HTMLTextAreaElement>("[name=message]");
      const honeypot = form.querySelector<HTMLInputElement>("[name=company]");
      [name, email, msg].forEach((f) => {
        if (!f) return;
        const bad =
          !f.value.trim() ||
          ((f as HTMLInputElement).type === "email" &&
            !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.value));
        if (bad) invalid.push(f.name);
      });
      if (invalid.length) return setFailure({ key: "form_err_check", fields: invalid });

      // Not `disabled`: that would drop the keyboard's focus to the top of the page.
      busy.current = true;
      btn?.setAttribute("aria-disabled", "true");
      if (btn) btn.style.opacity = "0.75";
      setSending(true);

      let answer: Failure = { key: "form_err_send" };
      try {
        const res = await fetch("/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name?.value ?? "",
            email: email?.value ?? "",
            type: type?.value ?? "",
            message: msg?.value ?? "",
            company: honeypot?.value ?? "",
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; field?: string };
        if (res.ok && data.ok) {
          form.querySelectorAll<HTMLElement>("[data-field]").forEach((f) => {
            f.style.transition = "opacity .4s, height .4s";
            f.style.opacity = ".4";
          });
          const at = document.activeElement;
          const stayed = !at || at === document.body || at === btn;
          if (btn) btn.style.display = "none";
          setSent(stayed ? "focus" : "say");
          return;
        }
        if (res.status === 429) answer = { key: "form_err_rate" };
        if (data.field && data.field in FIELD_LABELS) answer = { key: "form_err_check", fields: [data.field] };
      } catch {
        // Offline or cut off: the general sentence says what to do.
      }
      setFailure(answer);
      setSending(false);
      busy.current = false;
      btn?.removeAttribute("aria-disabled");
      if (btn) btn.style.opacity = "1";
    };
    // A field being corrected stops being announced as wrong.
    const onInput = (e: Event) => {
      const { name } = e.target as HTMLInputElement;
      setAtFault((now) => (now.includes(name) ? now.filter((n) => n !== name) : now));
    };
    form.addEventListener("input", onInput);
    form.addEventListener("submit", onSubmit);

    return () => {
      form.removeEventListener("input", onInput);
      form.removeEventListener("submit", onSubmit);
    };
  }, []);

  const success = (
    <div data-form-success ref={doneRef} tabIndex={-1}>
      <span aria-hidden="true" style={{ fontSize: 18 }}>✓</span>
      <span>{t("form_ok")}</span>
    </div>
  );

  return (
    <section id="contact">
      <div aria-hidden="true" data-glow />
      <div data-contact-wrap>
        <SectionTag num={sectionNumber} labelKey="sec_contact" center />
        <SplitHeading
          style={{
            margin: available ? "0 0 20px" : "0 0 56px",
            textAlign: "center",
            fontFamily: anton,
            fontWeight: 400,
            fontSize: "clamp(38px,8vw,120px)",
            lineHeight: 0.92,
            letterSpacing: "-.01em",
            textTransform: "uppercase",
            color: "#F2EFE8",
          }}
          parts={[
            { text: t("contact_h1") },
            {
              text: t("contact_h2"),
              br: true,
              whole: true,
              style: {
                background: "linear-gradient(100deg,#FF6A2C,#FFB07A 45%,#33CFD6)",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                color: "transparent",
              },
            },
          ]}
        />
        {available ? (
          <Reveal data-avail>
            <span>
              <span style={{ width: 8, height: 8, borderRadius: 100, background: "#4ade80", animation: "pulseDot 2.4s infinite" }} />
              {t("contact_avail")}
            </span>
          </Reveal>
        ) : null}

        <div data-contact-grid data-alone={alone || undefined}>
          {/* form */}
          <Reveal as="form" ref={formRef} data-form style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div data-field>
              <label data-flabel htmlFor="contact-name">{t("form_name")}</label>
              <input data-input id="contact-name" {...fault("name")} required name="name" type="text" maxLength={MAX_LENGTH.name} placeholder={t("form_name_ph")} />
            </div>
            <div data-field>
              <label data-flabel htmlFor="contact-email">{t("form_email")}</label>
              <input data-input id="contact-email" {...fault("email")} required name="email" type="email" maxLength={MAX_LENGTH.email} placeholder={t("form_email_ph")} />
            </div>
            <div data-field>
              <label data-flabel htmlFor="contact-type">{t("form_type")}</label>
              <select data-input id="contact-type" {...fault("type")} name="type">
                {PROJECT_TYPES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </div>
            <div data-field>
              <label data-flabel htmlFor="contact-msg">{t("form_msg")}</label>
              <textarea
                data-input
                id="contact-msg"
                name="message"
                required
                aria-invalid={atFault.includes("message") || undefined}
                rows={4}
                maxLength={MAX_LENGTH.message}
                aria-describedby={
                  [atFault.includes("message") && "contact-error", length >= COUNT_FROM && "brief-count"]
                    .filter(Boolean)
                    .join(" ") || undefined
                }
                onChange={(e) => setLength(e.target.value.length)}
                placeholder={t("form_msg_ph")}
              />
              {length >= COUNT_FROM ? (
                <span id="brief-count" dir="ltr" style={{ ...mono, fontSize: 11, color: "#8A8F98", alignSelf: "flex-end" }}>
                  {length} / {MAX_LENGTH.message}
                </span>
              ) : null}
            </div>
            {/* honeypot — hidden from users, catches bots */}
            <input type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" data-honey />
            <button
              type="submit"
              data-btn
              data-magnetic
              data-cursor="send"
            >
              <span data-form-btn-label>{t(sending ? "form_sending" : "form_send")}</span>
              <svg data-arrow data-fwd width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M1 8H15M15 8L8 1M15 8L8 15" stroke="#08090C" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {/* In the page from the start, so that what appears in it is announced. */}
            <div role="status" data-form-status>
              {sent === "say" ? success : null}
            </div>
            {sent === "focus" ? success : null}
            <div data-form-error id="contact-error" role="alert">
              {failure ? [t((!social.email && WITHOUT_EMAIL[failure.key]) || failure.key), failure.fields?.map((f) => t(FIELD_LABELS[f] ?? "form_msg")).join("\u00a0· ")].filter(Boolean).join(" ") : null}
            </div>
          </Reveal>

          {/* direct */}
          <Reveal delay={80} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {social.email ? (
              <a href={`mailto:${social.email}`} data-contact-row="main" data-spot data-cursor="email">
                <div data-cval>
                  <div data-flabel="row">{t("form_email")}</div>
                  <div data-cbig>
                    <bdi dir="ltr">{social.email}</bdi>
                  </div>
                </div>
                <span data-arrow>↗</span>
              </a>
            ) : null}
            {social.whatsapp ? (
              <a href={social.whatsapp} target="_blank" rel="noopener" data-contact-row="main" data-spot data-cursor="whatsapp">
                <div data-cval>
                  <div data-flabel="row">{t("contact_whatsapp")}</div>
                  <div data-cbig>
                    <bdi dir="ltr">{social.whatsappDisplay || social.whatsapp.replace(/^https?:\/\//, "")}</bdi>
                  </div>
                </div>
                <span data-arrow>↗</span>
              </a>
            ) : null}
            {links.length ? (
              <div data-socials>
                {links.map(([key, label]) => (
                  <a key={key} href={social[key]} target="_blank" rel="noopener" data-contact-row="social" data-spot data-cursor={key}>
                    {label}
                  </a>
                ))}
              </div>
            ) : null}
            <div data-panel data-based>
              <div data-flabel="row">{t("contact_based")}</div>
              <div data-cbig>
                {t("contact_city")}
                {available ? (
                  <>
                    {"\u00a0· "}
                    <span data-remote>{t("contact_remote")}</span>
                  </>
                ) : null}
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
