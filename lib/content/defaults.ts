// The content the site shipped with, used to seed the database and as the no-database fallback.
import { clients, marqueeLogos } from "../clients";
import { ar, en } from "../i18n";
import { BEHANCE_PROFILE, projects } from "../projects";
import { social } from "../site";
import { aiTools, courses, meters, services } from "../skills";
import type { PaletteKey } from "./palettes";

export type SiteSettings = {
  general: {
    availableForWork: boolean;
    behanceProfileUrl: string;
    seoTitle: string;
    seoDescription: string;
  };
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
    courses: string[];
  };
  textOverrides: Record<string, { en?: string; ar?: string }>;
};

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
  },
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
    courses: [...courses],
  },
  textOverrides: {},
};
