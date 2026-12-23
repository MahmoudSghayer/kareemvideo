import type { Metadata } from "next";
import { DownloadsBrowser } from "@/components/downloads/DownloadsBrowser";
import { NoScript } from "@/components/downloads/NoScript";
import { getCachedDownloadsIndex } from "@/lib/content/public";

export const revalidate = 300;

const title = "Downloads — Kareem Anis";
const description = "Free tools, presets and scripts from the edit bay of Kareem Anis.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/downloads" },
  openGraph: { title, description, url: "/downloads", type: "website", images: ["/opengraph-image.jpg"] },
};

export default async function DownloadsPage() {
  const { categories, items } = await getCachedDownloadsIndex();
  return (
    <main>
      <NoScript />
      <DownloadsBrowser categories={categories} items={items} />
    </main>
  );
}
