// The cuts and downloads as the categories screen lists them, built on the server and again on reload.
import type { DownloadDTO, PortfolioItemDTO } from "@/lib/content/types";
import type { CategoryItem } from "./CategoriesScreen";
import { previewUrl } from "./model";

export function categoryItems(cuts: PortfolioItemDTO[], downloads: DownloadDTO[]): CategoryItem[] {
  return [
    ...cuts.map((c) => ({ id: c.id, scope: "portfolio" as const, title: c.title, categoryId: c.categoryId, state: c.publicState, image: previewUrl(c), palette: c.palette })),
    ...downloads.map((d) => ({ id: d.id, scope: "download" as const, title: d.title, categoryId: d.categoryId, state: d.publicState, image: d.cover?.url ?? null, palette: null })),
  ];
}
