import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DownloadView } from "@/components/downloads/DownloadView";
import { getCachedDownloadBySlug, getCachedPublishedDownloadSlugs } from "@/lib/content/public";

export const revalidate = 300;
export const dynamicParams = true;

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  return (await getCachedPublishedDownloadSlugs()).map(({ slug }) => ({ slug }));
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params;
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

export default async function DownloadPage(props: Props) {
  const params = await props.params;
  const download = await getCachedDownloadBySlug(params.slug);
  if (!download) notFound();
  return (
    <main>
      <DownloadView download={download} />
    </main>
  );
}
