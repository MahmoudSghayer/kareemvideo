import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DownloadView } from "@/components/downloads/DownloadView";
import { NoScript } from "@/components/downloads/NoScript";
import { getCachedDownloadBySlug, getCachedPublishedDownloadSlugs } from "@/lib/content/public";

export const revalidate = 300;
export const dynamicParams = true;

type Props = { params: { slug: string } };

export async function generateStaticParams() {
  return (await getCachedPublishedDownloadSlugs()).map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const download = await getCachedDownloadBySlug(params.slug);
  if (!download) return {};
  const title = `${download.title} — Kareem Anis`;
  const description = download.summary ?? `Download ${download.title} by Kareem Anis.`;
  const url = `/downloads/${download.slug}`;
  const images = [download.cover?.url ?? "/opengraph-image.jpg"];
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default async function DownloadPage({ params }: Props) {
  const download = await getCachedDownloadBySlug(params.slug);
  if (!download) notFound();
  return (
    <main>
      <NoScript />
      <DownloadView download={download} />
    </main>
  );
}
