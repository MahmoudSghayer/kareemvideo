"use client";

// General, Contact & social, and the About counters.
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

export function GeneralTab(props: TabProps) {
  const state = useSettingsForm("general", props, same, same);
  const { form, setForm, error } = state;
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
      <SaveBar state={state} />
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
