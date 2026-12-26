"use client";

// General, Contact & social, and the About counters.
import { useEffect, useState } from "react";
import { Field, Input, Panel, Switch, Textarea } from "@/components/admin/ui";
import { SITE_URL } from "@/lib/site";
import type { SiteSettings } from "@/lib/content/types";
import { SaveBar, useSettingsForm, type TabProps } from "./common";

const same = <T,>(value: T) => value;
const HOST = new URL(SITE_URL).host;

const Count = ({ value, max }: { value: string; max: number }) => (
  <span className="font-mono text-[11px]">
    {value.length} / {max}
  </span>
);

interface ReviewsSetting {
  enabled: boolean;
  autoApprove: boolean;
}

// Nothing saved yet: visitors may rate, and comments wait for the owner.
const toReviews = (value: unknown): ReviewsSetting => ({ enabled: true, autoApprove: false, ...(value as Partial<ReviewsSetting> | undefined) });

export function GeneralTab(props: TabProps) {
  // Three settings keys share this tab and its one bar. Each is saved only if it changed, against
  // its own version, so a change made elsewhere to one of them is still refused.
  const [changed, setChanged] = useState({ general: false, reviews: false, mediaGuard: false });
  const [report] = useState(() => {
    const of = (key: "general" | "reviews" | "mediaGuard") => (value: boolean) =>
      setChanged((now) => (now[key] === value ? now : { ...now, [key]: value }));
    return { general: of("general"), reviews: of("reviews"), mediaGuard: of("mediaGuard") };
  });
  const { onDirty } = props;
  useEffect(() => onDirty(Object.values(changed).some(Boolean)), [changed, onDirty]);

  const state = useSettingsForm("general", { ...props, onDirty: report.general }, same, same);
  const reviews = useSettingsForm("reviews", { ...props, onDirty: report.reviews }, toReviews, same);
  const guard = useSettingsForm("mediaGuard", { ...props, onDirty: report.mediaGuard }, same, same);
  const { form, setForm, error } = state;
  const parts = [state, reviews, guard];
  const conflicting = parts.filter((part) => part.failure?.code === "conflict");
  const all = {
    dirty: parts.some((part) => part.dirty),
    busy: parts.some((part) => part.busy),
    loading: parts.some((part) => part.loading),
    failure: conflicting[0]?.failure ?? state.failure ?? reviews.failure ?? guard.failure,
    save: () => parts.forEach((part) => part.dirty && void part.save()),
    discard: () => parts.forEach((part) => part.discard()),
    loadLatest: () => conflicting.forEach((part) => void part.loadLatest()),
  };
  const set = (change: Partial<SiteSettings["general"]>) => setForm((f) => ({ ...f, ...change }));
  return (
    <div className="flex flex-col gap-6">
      <Panel eyebrow="Home page" title="Availability and archive">
        <Switch
          checked={form.availableForWork}
          onChange={(availableForWork) => set({ availableForWork })}
          label="Available for work"
          description="The green badge in the hero"
        />
        <Field label="Behance profile link" hint="Where “View full archive” goes. Leave it empty to hide that button." error={error("behanceProfileUrl")}>
          <Input type="url" value={form.behanceProfileUrl} onChange={(e) => set({ behanceProfileUrl: e.target.value })} />
        </Field>
        <Switch
          checked={form.showDownloadCounts}
          onChange={(showDownloadCounts) => set({ showDownloadCounts })}
          label="Show download counts on the site"
          description="Visitors see how often each item was downloaded"
        />
        <Switch
          checked={guard.form.enabled}
          onChange={(enabled) => guard.setForm({ enabled })}
          label="Protect pictures and videos from saving"
          description="Stops right-click, drag and long-press saving. A determined visitor can still capture the screen."
        />
      </Panel>
      <Panel eyebrow="On your cuts" title="Ratings and comments">
        <Switch
          checked={reviews.form.enabled}
          onChange={(enabled) => reviews.setForm((f) => ({ ...f, enabled }))}
          label="Let visitors rate and comment"
          description="Visitors can give a cut one to five stars and leave a comment."
        />
        <Switch
          checked={reviews.form.autoApprove}
          onChange={(autoApprove) => reviews.setForm((f) => ({ ...f, autoApprove }))}
          label="Show comments without my approval"
          description="A comment or a name appears at once instead of waiting for you in Reviews."
        />
      </Panel>
      <Panel eyebrow="Search engines" title="How you show up">
        <Field label="Search title" hint={<Count value={form.seoTitle} max={140} />} error={error("seoTitle")}>
          <Input value={form.seoTitle} maxLength={140} onChange={(e) => set({ seoTitle: e.target.value })} />
        </Field>
        <Field label="Search description" hint={<Count value={form.seoDescription} max={400} />} error={error("seoDescription")}>
          <Textarea value={form.seoDescription} maxLength={400} onChange={(e) => set({ seoDescription: e.target.value })} />
        </Field>
        <figure aria-label="Search result preview" className="m-0 flex flex-col gap-1.5 rounded-[22px] bg-gradient-to-br from-white/[.07] to-teal/[.07] p-5">
          <figcaption className="font-mono text-[11px] uppercase tracking-[.2em] text-mono">Preview · search result</figcaption>
          <span className="text-[13px] text-muted">{HOST}</span>
          <span className="truncate text-[18px] text-teal-light">{form.seoTitle}</span>
          <span className="line-clamp-2 text-[13.5px] leading-relaxed text-body">{form.seoDescription}</span>
        </figure>
      </Panel>
      <SaveBar state={all} />
    </div>
  );
}

const SOCIAL: { key: keyof SiteSettings["social"]; label: string; where: string; type: string }[] = [
  { key: "email", label: "Email address", where: "Contact section, the email row", type: "email" },
  { key: "whatsapp", label: "WhatsApp link", where: "Contact section, opened by the WhatsApp row", type: "url" },
  { key: "whatsappDisplay", label: "WhatsApp number as written", where: "Contact section, the text on the WhatsApp row", type: "text" },
  { key: "behance", label: "Behance", where: "Contact section, the Behance button", type: "url" },
  { key: "instagram", label: "Instagram", where: "Contact section, the Instagram button", type: "url" },
  { key: "tiktok", label: "TikTok", where: "Contact section, the TikTok button", type: "url" },
  { key: "linkedin", label: "LinkedIn", where: "Contact section, the LinkedIn button", type: "url" },
];

export function ContactTab(props: TabProps) {
  const state = useSettingsForm("social", props, same, same);
  const { form, setForm, error } = state;
  return (
    <div className="flex flex-col gap-6">
      <Panel eyebrow="How people reach you" title="Contact & social">
        <p className="m-0 text-[13.5px] text-muted">A field left empty hides its button on the site.</p>
        <div className="grid gap-5 md:grid-cols-2">
          {SOCIAL.map((field) => (
            <Field key={field.key} label={field.label} hint={field.where} error={error(field.key)}>
              <Input type={field.type} dir="ltr" value={form[field.key]} onChange={(e) => setForm((f) => ({ ...f, [field.key]: e.target.value }))} />
            </Field>
          ))}
        </div>
      </Panel>
      <SaveBar state={state} />
    </div>
  );
}

const COUNTERS = [
  { key: "years", label: "Years Editing" },
  { key: "projects", label: "Signature Projects" },
  { key: "views", label: "Views Generated" },
  { key: "brands", label: "Brands & Creators" },
] as const;

type CounterForm = Record<(typeof COUNTERS)[number]["key"], { value: string; suffix: string }>;

const toCounters = (stats: SiteSettings["stats"]) =>
  Object.fromEntries(COUNTERS.map(({ key }) => [key, { value: String(stats[key].value), suffix: stats[key].suffix }])) as CounterForm;
// An empty box is not zero: the server must refuse it.
const fromCounters = (form: CounterForm) =>
  Object.fromEntries(
    COUNTERS.map(({ key }) => [key, { value: form[key].value.trim() === "" ? null : Number(form[key].value), suffix: form[key].suffix }]),
  );

export function NumbersTab(props: TabProps) {
  const state = useSettingsForm("stats", props, toCounters, fromCounters);
  const { form, setForm, error } = state;
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-5 sm:grid-cols-2">
        {COUNTERS.map(({ key, label }) => (
          <Panel key={key} eyebrow="About counter" title={label}>
            <span aria-hidden="true" className="ka-text-brand font-anton text-[52px] leading-none">
              {form[key].value || "0"}
              {form[key].suffix}
            </span>
            <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3">
              <Field label={`${label}: number`} error={error(`${key}.value`)}>
                <Input type="number" min={0} inputMode="numeric" value={form[key].value} onChange={(e) => setForm((f) => ({ ...f, [key]: { ...f[key], value: e.target.value } }))} />
              </Field>
              <Field label="Suffix" error={error(`${key}.suffix`)}>
                <Input value={form[key].suffix} maxLength={8} onChange={(e) => setForm((f) => ({ ...f, [key]: { ...f[key], suffix: e.target.value } }))} />
              </Field>
            </div>
          </Panel>
        ))}
      </div>
      <SaveBar state={state} />
    </div>
  );
}
