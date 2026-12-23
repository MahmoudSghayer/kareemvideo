import type { MetadataRoute } from "next";
import { getCachedPublishedDownloadSlugs } from "@/lib/content/public";
import { SITE_URL } from "@/lib/site";

// Built per request: a route handler's stored output is not dropped by `revalidateTag` or
// `revalidatePath` when self-hosted. The query behind it is cached and tagged, so this is cheap.
export const dynamic = "force-dynamic";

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
