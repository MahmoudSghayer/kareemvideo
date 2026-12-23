import "server-only";
import { eq } from "drizzle-orm";
import {
  DEFAULT_CLIENTS,
  DEFAULT_DOWNLOAD_CATEGORIES,
  DEFAULT_PORTFOLIO_CATEGORIES,
  DEFAULT_PORTFOLIO_ITEMS,
  DEFAULT_SERVICES,
  DEFAULT_SETTINGS,
} from "@/lib/content/defaults";
import { getDb, type Db } from "./client";
import { categories, clients, portfolioItems, services, siteSettings } from "./schema";

export const SEED_MARKER = "_seeded";

/** Returns false when the database was already seeded. */
export async function seed(db: Db = getDb()): Promise<boolean> {
  return db.transaction(async (tx) => {
    // Claiming the marker first makes concurrent seeds safe: the loser blocks, then inserts nothing.
    const claimed = await tx
      .insert(siteSettings)
      .values({ key: SEED_MARKER, value: { seededAt: new Date().toISOString() } })
      .onConflictDoNothing()
      .returning({ key: siteSettings.key });
    if (claimed.length === 0) return false;

    await tx
      .insert(categories)
      .values([
        ...DEFAULT_PORTFOLIO_CATEGORIES.map((c) => ({ ...c, scope: "portfolio" as const })),
        ...DEFAULT_DOWNLOAD_CATEGORIES.map((c) => ({ ...c, scope: "download" as const })),
      ])
      .onConflictDoNothing();

    const rows = await tx.select().from(categories).where(eq(categories.scope, "portfolio"));
    const categoryIds = new Map(rows.map((c) => [c.slug, c.id]));

    const publishedAt = new Date();
    await tx
      .insert(portfolioItems)
      .values(
        DEFAULT_PORTFOLIO_ITEMS.map(({ categorySlug, ...item }) => ({
          ...item,
          categoryId: categoryIds.get(categorySlug) ?? null,
          publishedAt,
        })),
      )
      .onConflictDoNothing();

    await tx.insert(services).values(DEFAULT_SERVICES);
    await tx.insert(clients).values(DEFAULT_CLIENTS);
    await tx
      .insert(siteSettings)
      .values(Object.entries(DEFAULT_SETTINGS).map(([key, value]) => ({ key, value })))
      .onConflictDoNothing();
    return true;
  });
}
