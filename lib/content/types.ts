// Shapes shared by the server, the dashboard and the public components. No server imports.
import type { AssetDTO } from "../storage/assets";
import type { ExperienceScene, Localized, SiteSettings } from "./defaults";
import type { PaletteKey } from "./palettes";

export type { AssetDTO, ExperienceScene, Localized, SiteSettings, PaletteKey };

export type ContentStatus = "draft" | "published";
export type CategoryScope = "portfolio" | "download";
export type MediaType = "video" | "image" | "link";
/** Whether the public site shows it, and if not why. `no_files` applies to downloads only. */
export type PublicState = "live" | "draft" | "hidden_category" | "no_files";

export type CategoryDTO = {
  id: string;
  scope: CategoryScope;
  slug: string;
  name: string;
  nameAr: string | null;
  description: string | null;
  isVisible: boolean;
  sortOrder: number;
  itemCount: number;
  publishedCount: number;
};

export type PortfolioItemDTO = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  mediaType: MediaType;
  media: AssetDTO | null;
  cover: AssetDTO | null;
  hasPreview: boolean;
  externalUrl: string | null;
  metaLine: string | null;
  badge: string | null;
  tags: string[];
  palette: PaletteKey;
  categoryId: string | null;
  isFeatured: boolean;
  status: ContentStatus;
  publicState: Exclude<PublicState, "no_files">;
  sortOrder: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ServiceDTO = {
  id: string;
  title: string;
  description: string;
  titleAr: string | null;
  descriptionAr: string | null;
  isVisible: boolean;
  sortOrder: number;
};

/** "mono" matches the other logos; "original" shows the file as uploaded. */
export type LogoStyle = "mono" | "original";

export type ClientDTO = {
  id: string;
  name: string;
  industry: string | null;
  url: string | null;
  logo: AssetDTO | null;
  logoPath: string | null;
  logoUrl: string | null;
  logoStyle: LogoStyle;
  wallHeight: number;
  marqueeHeight: number;
  showInWall: boolean;
  showInMarquee: boolean;
  sortOrder: number;
};

export type DownloadFileDTO = {
  id: string;
  versionId: string;
  asset: AssetDTO;
  label: string | null;
  platform: string | null;
  isPrimary: boolean;
  sortOrder: number;
  downloadCount: number;
};

export type DownloadVersionDTO = {
  id: string;
  downloadId: string;
  version: string;
  changelog: string | null;
  releasedAt: string;
  isCurrent: boolean;
  files: DownloadFileDTO[];
};

export type DownloadDTO = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  description: string | null;
  categoryId: string | null;
  cover: AssetDTO | null;
  tags: string[];
  fileTypeLabel: string | null;
  docsUrl: string | null;
  githubUrl: string | null;
  isFeatured: boolean;
  status: ContentStatus;
  publicState: PublicState;
  sortOrder: number;
  downloadCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  currentVersion: {
    id: string;
    version: string;
    releasedAt: string;
    fileCount: number;
    totalSizeBytes: number;
  } | null;
};

export type DownloadDetailDTO = DownloadDTO & {
  versions: DownloadVersionDTO[];
  screenshots: { id: string; asset: AssetDTO }[];
};

export type AssetUsage = {
  type:
    | "portfolio-media"
    | "portfolio-cover"
    | "client-logo"
    | "download-cover"
    | "download-file"
    | "download-screenshot"
    | "site-hero"
    | "site-grade"
    | "site-about";
  entityId: string;
  title: string;
  adminPath: string;
};

export type AssetAdminDTO = AssetDTO & { usage: AssetUsage[] };

export type HeroVisual = "picture" | "rings";
export type HeroPictureStyle = "cutout" | "framed";

/** The dashboard's view of the home page hero. `asset` null = the built-in picture. */
export interface HeroSettingsDTO {
  visual: HeroVisual;
  style: HeroPictureStyle;
  asset: AssetDTO | null;
  updatedAt: string | null;
}

export type ReviewStatus = "pending" | "approved" | "hidden";

export interface AdminReviewDTO {
  id: string;
  rating: number;
  comment: string | null;
  authorName: string | null;
  status: ReviewStatus;
  lang: "en" | "ar";
  createdAt: string;
  cut: { id: string; title: string; slug: string };
}

export interface AdminReviewPage {
  items: AdminReviewDTO[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<ReviewStatus, number>;
}

/** The dashboard's view of the before/after section. The site uses these only when both are set. */
export interface GradeSettingsDTO {
  before: AssetDTO | null;
  after: AssetDTO | null;
  updatedAt: string | null;
}

/** The dashboard's view of the About section's picture. `asset` null = the built-in one. */
export interface AboutSettingsDTO {
  asset: AssetDTO | null;
  updatedAt: string | null;
}

export type BulkResult = { updated: number; skipped: { id: string; reason: string }[] };

export type StatsOverview = {
  pendingReviews: number;
  counts: {
    portfolioTotal: number;
    portfolioPublished: number;
    portfolioDrafts: number;
    portfolioLive: number;
    portfolioWithoutPreview: number;
    videos: number;
    images: number;
    links: number;
    downloadsTotal: number;
    downloadsPublished: number;
    downloadsLive: number;
    /** Published, but hidden from visitors because the current version has no file. */
    downloadsWithoutFiles: number;
    portfolioCategories: number;
    downloadCategories: number;
    services: number;
    clients: number;
    files: number;
  };
  storage: {
    totalBytes: number;
    publicBytes: number;
    privateBytes: number;
    byKind: { kind: AssetDTO["kind"]; count: number; bytes: number }[];
    unusedCount: number;
    unusedBytes: number;
    pendingCount: number;
    deletingCount: number;
  };
  downloads: {
    total: number;
    last30Days: number;
    byDay: { date: string; count: number }[];
    top: { id: string; slug: string; title: string; downloadCount: number }[];
  };
  recentUploads: AssetAdminDTO[];
  recentContent: {
    type: "portfolio" | "download";
    id: string;
    title: string;
    status: ContentStatus;
    publicState: PublicState;
    updatedAt: string;
    adminPath: string;
  }[];
};

// Public shapes: never drafts, private storage keys or ids of private objects.

export interface PublicHeroPicture {
  url: string;
  width: number;
  height: number;
  style: HeroPictureStyle;
}

/** A picture of the owner's own, as the page lays it out. */
export interface PublicPicture {
  url: string;
  width: number;
  height: number;
}

/** The owner's before/after pair; never one without the other. */
export interface PublicGrade {
  before: PublicPicture;
  after: PublicPicture;
}

/** `picture` null = the built-in picture. */
export interface PublicHero {
  visual: HeroVisual;
  picture: PublicHeroPicture | null;
}

export type PublicImage = {
  url: string;
  width: number | null;
  height: number | null;
  blurDataUrl: string | null;
};

export type PublicCategory = {
  id: string;
  slug: string;
  name: string;
  nameAr: string | null;
  description: string | null;
};

export type PublicPortfolioItem = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  mediaType: MediaType;
  media: {
    url: string;
    mimeType: string;
    width: number | null;
    height: number | null;
    durationSeconds: number | null;
  } | null;
  cover: PublicImage | null;
  externalUrl: string | null;
  metaLine: string | null;
  badge: string | null;
  tags: string[];
  palette: PaletteKey;
  categoryId: string | null;
  isFeatured: boolean;
  /** Over approved reviews; null when there are none or reviews are off. */
  rating: { average: number; count: number } | null;
};

export interface PublicReview {
  id: string;
  rating: number;
  comment: string;
  authorName: string | null;
  createdAt: string;
}

export interface PublicCutReviews {
  enabled: boolean;
  average: number | null;
  count: number;
  /** Approved reviews that have a comment, newest first. */
  reviews: PublicReview[];
}

export type PublicService = { id: string; title: Localized; description: Localized };

export type PublicClient = {
  id: string;
  name: string;
  industry: string | null;
  url: string | null;
  logoUrl: string;
  logoWidth: number | null;
  logoHeight: number | null;
  logoStyle: LogoStyle;
  wallHeight: number;
  marqueeHeight: number;
};

export type PublicDownloadFile = {
  id: string;
  label: string | null;
  platform: string | null;
  filename: string;
  ext: string;
  kind: AssetDTO["kind"];
  sizeBytes: number;
  isPrimary: boolean;
};

export type PublicDownloadCard = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  tags: string[];
  fileTypeLabel: string;
  isFeatured: boolean;
  category: PublicCategory | null;
  cover: PublicImage | null;
  currentVersion: {
    version: string;
    releasedAt: string;
    totalSizeBytes: number;
    fileCount: number;
    primaryFileId: string | null;
  } | null;
  downloadCount: number | null;
  publishedAt: string;
  updatedAt: string;
};

export type PublicDownloadDetail = PublicDownloadCard & {
  description: string | null;
  docsUrl: string | null;
  githubUrl: string | null;
  screenshots: PublicImage[];
  versions: {
    id: string;
    version: string;
    changelog: string | null;
    releasedAt: string;
    isCurrent: boolean;
    files: PublicDownloadFile[];
  }[];
};

export type HomeContent = {
  settings: SiteSettings;
  portfolio: { categories: PublicCategory[]; items: PublicPortfolioItem[] };
  services: PublicService[];
  clients: { wall: PublicClient[]; marquee: PublicClient[] };
  featuredDownloads: PublicDownloadCard[];
  hasDownloads: boolean;
  hero: PublicHero;
  /** Null = the built-in pair. */
  grade: PublicGrade | null;
  /** The About section's picture; null = the built-in one. */
  about: PublicPicture | null;
};
