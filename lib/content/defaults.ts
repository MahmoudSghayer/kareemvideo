// The content the site shipped with, used to seed the database and as the no-database fallback.
import { clients, marqueeLogos } from "../clients";
import { ar, en } from "../i18n";
import { BEHANCE_PROFILE, projects } from "../projects";
import { social } from "../site";
import { aiTools, courses, craftKeys, meters, services } from "../skills";
import type { PaletteKey } from "./palettes";

/** `ar` may be "", which means "use the English text". */
export type Localized = { en: string; ar: string };

export type ExperienceScene = {
  /** Stable, slug-like, unique within the list. */
  id: string;
  period: string;
  periodAr?: string;
  tone: "orange" | "teal" | "grey";
  title: Localized;
  subtitle: Localized | null;
  layout: "bullets" | "paragraph" | "chips";
  /** bullets: one per entry; paragraph: exactly one entry; chips: one per chip. */
  body: Localized[];
};

export type SiteSettings = {
  general: {
    availableForWork: boolean;
    behanceProfileUrl: string;
    seoTitle: string;
    seoDescription: string;
    showDownloadCounts: boolean;
  };
  mediaGuard: { enabled: boolean };
  social: {
    behance: string;
    instagram: string;
    tiktok: string;
    linkedin: string;
    whatsapp: string;
    whatsappDisplay: string;
    email: string;
  };
  stats: Record<"years" | "projects" | "views" | "brands", { value: number; suffix: string }>;
  skills: {
    meters: { name: string; value: number; tone: "orange" | "teal" }[];
    aiTools: string[];
  };
  crafts: Localized[];
  experience: { scenes: ExperienceScene[] };
  textOverrides: Record<string, { en?: string; ar?: string }>;
  reviews: { enabled: boolean; autoApprove: boolean };
};

const localized = (key: keyof typeof en): Localized => ({ en: en[key], ar: ar[key] ?? "" });

export interface DefaultCategory {
  slug: string;
  name: string;
  sortOrder: number;
}

function categoryList(entries: [slug: string, name: string][]): DefaultCategory[] {
  return entries.map(([slug, name], sortOrder) => ({ slug, name, sortOrder }));
}

export const DEFAULT_PORTFOLIO_CATEGORIES = categoryList([
  ["automotive", "Automotive"],
  ["food-beverage", "Food & Beverage"],
  ["short-form", "Short-Form"],
  ["healthcare", "Healthcare"],
  ["motion-graphics", "Motion Graphics"],
]);

export const DEFAULT_DOWNLOAD_CATEGORIES = categoryList([
  ["tools-apps", "Tools & Apps"],
  ["scripts", "Scripts"],
  ["automation", "Automation"],
  ["developer-utilities", "Developer Utilities"],
  ["source-code", "Source Code"],
  ["resources", "Resources"],
]);

export interface DefaultPortfolioItem {
  slug: string;
  title: string;
  metaLine: string;
  externalUrl: string;
  mediaType: "link";
  palette: PaletteKey;
  isFeatured: boolean;
  badge: string | null;
  tags: string[];
  categorySlug: string;
  status: "published";
  sortOrder: number;
}

const PROJECT_EXTRAS: Record<string, { palette: PaletteKey; categorySlug: string }> = {
  bmw: { palette: "teal-ember", categorySlug: "automotive" },
  gwm: { palette: "steel", categorySlug: "automotive" },
  jazora: { palette: "ember", categorySlug: "food-beverage" },
  viral: { palette: "violet", categorySlug: "short-form" },
  wans: { palette: "gold", categorySlug: "food-beverage" },
  damsel: { palette: "midnight", categorySlug: "short-form" },
  allcare: { palette: "azure", categorySlug: "healthcare" },
  animated: { palette: "aqua", categorySlug: "motion-graphics" },
};

export const DEFAULT_PORTFOLIO_ITEMS: DefaultPortfolioItem[] = projects.map((p, sortOrder) => {
  const extras = PROJECT_EXTRAS[p.id];
  if (!extras) throw new Error(`No palette/category mapping for project "${p.id}"`);
  // A badge chip ("100K+ VIEWS") replaced the tag chip on that card, so its tags are spelled out.
  const tags = p.featuredChips ?? (p.chipBadge ? ["TikTok", "Edit"] : p.chip.split(" · "));
  return {
    slug: p.id,
    title: p.title,
    metaLine: p.meta,
    externalUrl: p.href,
    mediaType: "link",
    palette: extras.palette,
    isFeatured: p.variant === "feature",
    badge: p.chipBadge ? p.chip : null,
    tags: [...tags],
    categorySlug: extras.categorySlug,
    status: "published",
    sortOrder,
  };
});

export const DEFAULT_SERVICES = services.map((s, sortOrder) => ({
  title: en[s.titleKey] as string,
  description: en[s.bodyKey] as string,
  titleAr: ar[s.titleKey] ?? null,
  descriptionAr: ar[s.bodyKey] ?? null,
  sortOrder,
}));

export interface DefaultClient {
  name: string;
  industry: string | null;
  url: string | null;
  logoPath: string;
  wallHeight: number;
  marqueeHeight: number;
  showInWall: boolean;
  showInMarquee: boolean;
  sortOrder: number;
}

const logoPath = (logo: string) => `/assets/logos/${logo}.png`;

const wallClients: Omit<DefaultClient, "sortOrder">[] = clients.map((c) => {
  const marquee = marqueeLogos.find((m) => m.logo === c.logo);
  return {
    name: c.name,
    industry: c.industry,
    url: c.href ?? null,
    logoPath: logoPath(c.logo),
    wallHeight: c.maxHeight,
    marqueeHeight: marquee?.height ?? 44,
    showInWall: true,
    showInMarquee: true,
  };
});

const marqueeOnly: Omit<DefaultClient, "sortOrder">[] = marqueeLogos
  .filter((m) => !clients.some((c) => c.logo === m.logo))
  .map((m) => ({
    name: m.alt,
    industry: null,
    url: null,
    logoPath: logoPath(m.logo),
    wallHeight: 52,
    marqueeHeight: m.height,
    showInWall: false,
    showInMarquee: true,
  }));

export const DEFAULT_CLIENTS: DefaultClient[] = [...wallClients, ...marqueeOnly].map(
  (client, sortOrder) => ({ ...client, sortOrder }),
);

export const DEFAULT_SETTINGS: SiteSettings = {
  general: {
    availableForWork: true,
    behanceProfileUrl: BEHANCE_PROFILE,
    seoTitle: "Kareem Anis — Video Editor & Colorist",
    seoDescription:
      "Kareem Anis — Cairo-based video editor, colorist and motion designer. 4+ years turning footage into cinematic stories for automotive, food, medical and creator brands.",
    showDownloadCounts: false,
  },
  mediaGuard: { enabled: true },
  social: {
    behance: social.behance,
    instagram: social.instagram,
    tiktok: social.tiktok,
    linkedin: social.linkedin,
    whatsapp: social.whatsapp,
    whatsappDisplay: social.whatsappDisplay,
    email: social.email,
  },
  stats: {
    years: { value: 4, suffix: "+" },
    projects: { value: 8, suffix: "" },
    views: { value: 1, suffix: "M+" },
    brands: { value: 10, suffix: "" },
  },
  skills: {
    meters: meters.map((m) => ({
      name: m.name,
      value: m.value,
      tone: m.gradient.includes("#FF6A2C") ? "orange" : "teal",
    })),
    aiTools: [...aiTools],
  },
  crafts: craftKeys.map(localized),
  experience: {
    scenes: [
      {
        id: "freelance-editor",
        period: "2024 — PRESENT",
        periodAr: "2024 — الآن",
        tone: "orange",
        title: localized("exp1_t"),
        subtitle: localized("exp1_s"),
        layout: "bullets",
        body: (["exp1_b1", "exp1_b2", "exp1_b3", "exp1_b4"] as const).map(localized),
      },
      {
        id: "physical-education-degree",
        period: "2020 — 2024",
        tone: "teal",
        title: localized("exp2_t"),
        subtitle: localized("exp2_s"),
        layout: "paragraph",
        body: [localized("exp2_b1")],
      },
      {
        id: "courses-training",
        period: "ONGOING",
        periodAr: "مستمر",
        tone: "grey",
        title: localized("exp3_t"),
        subtitle: null,
        layout: "chips",
        // Course names are shown in English in both languages.
        body: courses.map((course) => ({ en: course, ar: "" })),
      },
    ],
  },
  textOverrides: {},
  reviews: { enabled: true, autoApprove: false },
};

/** Pixel sizes of the PNGs in public/assets/logos, so seeded logos reserve their space. */
export const STATIC_LOGO_SIZES: Record<string, { width: number; height: number }> = {
  "/assets/logos/almutamyz.png": { width: 398, height: 555 },
  "/assets/logos/jazorakw.png": { width: 689, height: 704 },
  "/assets/logos/makfm.png": { width: 1704, height: 612 },
  "/assets/logos/manis.png": { width: 697, height: 699 },
  "/assets/logos/masterkey.png": { width: 676, height: 681 },
  "/assets/logos/reveera.png": { width: 917, height: 637 },
  "/assets/logos/symbol.png": { width: 376, height: 465 },
  "/assets/logos/vipgate.png": { width: 175, height: 233 },
  "/assets/logos/wans.png": { width: 773, height: 483 },
  "/assets/logos/yazan.png": { width: 747, height: 225 },
};
