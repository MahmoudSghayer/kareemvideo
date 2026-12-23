import "server-only";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { getDb, type Db, type Tx } from "@/lib/db/client";
import { categories, downloads, portfolioItems, type CategoryRow } from "@/lib/db/schema";
import type { CategoryCreate, CategoryUpdate } from "../schemas";
import type { CategoryDTO, CategoryScope } from "../types";
import {
  chooseSlug,
  fieldError,
  guardUnique,
  nextSortOrder,
  notFound,
  reorderRows,
  transaction,
} from "./common";

const order = [asc(categories.sortOrder), asc(categories.createdAt), asc(categories.id)];

async function itemCounts(db: Db | Tx) {
  const counts = new Map<string, { total: number; published: number }>();
  for (const table of [portfolioItems, downloads]) {
    const rows = await db
      .select({
        categoryId: table.categoryId,
        total: sql<number>`count(*)::int`,
        published: sql<number>`(count(*) filter (where ${table.status} = 'published'))::int`,
      })
      .from(table)
      .groupBy(table.categoryId);
    for (const row of rows) {
      if (row.categoryId) counts.set(row.categoryId, row);
    }
  }
  return counts;
}

async function toDTOs(db: Db | Tx, rows: CategoryRow[]): Promise<CategoryDTO[]> {
  const counts = await itemCounts(db);
  return rows.map((row) => ({
    id: row.id,
    scope: row.scope,
    slug: row.slug,
    name: row.name,
    nameAr: row.nameAr,
    description: row.description,
    isVisible: row.isVisible,
    sortOrder: row.sortOrder,
    itemCount: counts.get(row.id)?.total ?? 0,
    publishedCount: counts.get(row.id)?.published ?? 0,
  }));
}

export async function listCategories(scope?: CategoryScope): Promise<CategoryDTO[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(categories)
    .where(scope ? eq(categories.scope, scope) : undefined)
    .orderBy(asc(categories.scope), ...order);
  return toDTOs(db, rows);
}

async function takenSlugs(tx: Tx, scope: CategoryScope, excludeId?: string): Promise<Set<string>> {
  const rows = await tx
    .select({ slug: categories.slug })
    .from(categories)
    .where(
      and(eq(categories.scope, scope), excludeId ? ne(categories.id, excludeId) : undefined),
    );
  return new Set(rows.map((r) => r.slug));
}

const sameName = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Two equal names give visitors two identical filter chips. There is no unique index, because
 * stored data may already hold such pairs; the lock makes simultaneous requests take turns.
 */
async function assertNameFree(
  tx: Tx,
  scope: CategoryScope,
  name: string,
  excludeId?: string,
): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`category-name:${scope}`}))`);
  const rows = await tx
    .select({ name: categories.name })
    .from(categories)
    .where(
      and(eq(categories.scope, scope), excludeId ? ne(categories.id, excludeId) : undefined),
    );
  if (rows.some((row) => sameName(row.name) === sameName(name))) {
    throw fieldError("name", "Another category already has this name.");
  }
}

export async function createCategory(input: CategoryCreate): Promise<CategoryDTO> {
  return guardUnique(
    () =>
      transaction(async (tx) => {
        await assertNameFree(tx, input.scope, input.name);
        const slug = chooseSlug(input.slug, input.name, await takenSlugs(tx, input.scope));
        const sortOrder = await nextSortOrder(
          tx,
          categories,
          "end",
          eq(categories.scope, input.scope),
        );
        const rows = await tx
          .insert(categories)
          .values({ ...input, slug, sortOrder })
          .returning();
        return (await toDTOs(tx, rows))[0] as CategoryDTO;
      }),
    { retrySlug: !input.slug },
  );
}

export async function updateCategory(id: string, input: CategoryUpdate): Promise<CategoryDTO> {
  return guardUnique(() =>
    transaction(async (tx) => {
      const [row] = await tx.select().from(categories).where(eq(categories.id, id)).for("update");
      if (!row) throw notFound("category");
      // Only a changed name is checked, so an existing duplicate can still be edited.
      if (input.name !== undefined && sameName(input.name) !== sameName(row.name)) {
        await assertNameFree(tx, row.scope, input.name, id);
      }
      if (input.slug) chooseSlug(input.slug, "", await takenSlugs(tx, row.scope, id));
      const rows = await tx
        .update(categories)
        .set({ ...input, updatedAt: new Date() })
        .where(eq(categories.id, id))
        .returning();
      return (await toDTOs(tx, rows))[0] as CategoryDTO;
    }),
  );
}

/**
 * Items in the category become uncategorised. Uncategorised published items are public, so deleting
 * a hidden category first turns its items into drafts: nothing may reappear by being deleted.
 */
export async function deleteCategory(
  id: string,
): Promise<{ affectedItems: number; unpublishedItems: number }> {
  return transaction(async (tx) => {
    const [row] = await tx.select().from(categories).where(eq(categories.id, id)).for("update");
    if (!row) throw notFound("category");
    let unpublishedItems = 0;
    if (!row.isVisible) {
      for (const table of [portfolioItems, downloads]) {
        // Locked first, so an item being published right now is waited for and then seen.
        await tx.select({ id: table.id }).from(table).where(eq(table.categoryId, id)).for("update");
        const drafted = await tx
          .update(table)
          .set({ status: "draft", updatedAt: new Date() })
          .where(and(eq(table.categoryId, id), eq(table.status, "published")))
          .returning({ id: table.id });
        unpublishedItems += drafted.length;
      }
    }
    const affectedItems = (await itemCounts(tx)).get(id)?.total ?? 0;
    await tx.delete(categories).where(eq(categories.id, id));
    return { affectedItems, unpublishedItems };
  });
}

export async function reorderCategories(scope: CategoryScope, ids: string[]): Promise<void> {
  await transaction((tx) =>
    reorderRows(tx, categories, order, ids, eq(categories.scope, scope)),
  );
}
