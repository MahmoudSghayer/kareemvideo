import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

const STATIC_PAGES: { path: string; changeFrequency: "weekly" | "monthly"; priority: number }[] = [
  { path: "/", changeFrequency: "monthly", priority: 1 },
  { path: "/downloads", changeFrequency: "weekly", priority: 0.8 },
];

// Individual download pages get appended to this list once they exist.
export default function sitemap(): MetadataRoute.Sitemap {
  return STATIC_PAGES.map(({ path, ...page }) => ({ url: new URL(path, SITE_URL).toString(), ...page }));
}
