import type { MetadataRoute } from "next";
import { getCachedPublishedDownloadSlugs } from "@/lib/content/public";
import { SITE_URL } from "@/lib/site";

export const revalidate = 300;

const url = (path: string) => new URL(path, SITE_URL).toString();

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const home: MetadataRoute.Sitemap = [{ url: url("/"), changeFrequency: "monthly", priority: 1 }];
  const downloads = await getCachedPublishedDownloadSlugs();
  if (downloads.length === 0) return home;
  return [
    ...home,
    {
      url: url("/downloads"),
      changeFrequency: "weekly",
      priority: 0.8,
      lastModified: downloads.map((d) => d.updatedAt).sort().at(-1),
    },
    ...downloads.map(({ slug, updatedAt }) => ({
      url: url(`/downloads/${slug}`),
      lastModified: updatedAt,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
