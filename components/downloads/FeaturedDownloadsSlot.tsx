"use client";

import dynamic from "next/dynamic";
import type { PublicDownloadCard } from "@/lib/content/types";

// next/dynamic only splits a client component when the import itself is in client code.
const FeaturedDownloads = dynamic(() => import("./FeaturedDownloads").then((mod) => mod.FeaturedDownloads));

export function FeaturedDownloadsSlot({ items }: { items: PublicDownloadCard[] }) {
  return items.length ? <FeaturedDownloads items={items} /> : null;
}
