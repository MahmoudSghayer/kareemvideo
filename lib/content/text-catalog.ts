// The site strings the owner may override, derived from the dictionaries so new keys appear alone.
import { ar, en, type I18nKey } from "../i18n";

/** These are edited as structured content (services, crafts, experience) instead. */
const STRUCTURED = /^(svc\d+_|craft_|exp\d+_)/;

// The missing-page texts are fixed: the root 404 is drawn without the site's settings, so an
// override could only apply to one of the two screens.
const FIXED = /^nf_/;

const GROUP_LABELS: Record<string, string> = {
  nav: "Navigation",
  cta: "Call to action",
  hero: "Hero",
  btn: "Buttons",
  about: "About",
  stat: "Statistics",
  grade: "Color grade",
  work: "Work",
  skills: "Skills",
  exp: "Experience",
  services: "Services",
  clients: "Clients",
  contact: "Contact",
  form: "Contact form",
  rev: "Ratings",
  foot: "Footer",
  sec: "Section labels",
};

const OTHER = "other";

export interface TextCatalogGroup {
  group: string;
  label: string;
  keys: { key: string; en: string; ar: string }[];
}

export function isOverridableKey(key: string): boolean {
  return Object.prototype.hasOwnProperty.call(en, key) && !STRUCTURED.test(key) && !FIXED.test(key);
}

export function getTextCatalog(): TextCatalogGroup[] {
  const groups = new Map<string, TextCatalogGroup>();
  for (const key of Object.keys(en) as I18nKey[]) {
    if (!isOverridableKey(key)) continue;
    const prefix = key.split("_")[0] as string;
    const group = Object.prototype.hasOwnProperty.call(GROUP_LABELS, prefix) ? prefix : OTHER;
    let entry = groups.get(group);
    if (!entry) {
      entry = { group, label: GROUP_LABELS[group] ?? "Other", keys: [] };
      groups.set(group, entry);
    }
    entry.keys.push({ key, en: en[key], ar: ar[key] ?? "" });
  }
  return [...groups.values()];
}
