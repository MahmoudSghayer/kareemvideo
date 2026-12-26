import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import { getDb, type Db, type Tx } from "@/lib/db/client";
import { mediaAssets, siteMedia, type SiteMediaRow } from "@/lib/db/schema";
import { HttpError } from "@/lib/http/errors";
import { toAssetDTO } from "@/lib/storage/assets";
import { GRADE_SLOTS } from "../grade";
import { heroOptions } from "../hero";
import type { AboutUpdate, GradeUpdate, HeroUpdate } from "../schemas";
import type { AboutSettingsDTO, GradeSettingsDTO, HeroSettingsDTO } from "../types";
import { assetsById, claimAssets, guardUnique, purgeNow, tombstoneUnused, transaction } from "./common";

async function toDTO(db: Db | Tx, row: SiteMediaRow | undefined): Promise<HeroSettingsDTO> {
  const asset = row?.assetId ? (await assetsById(db, [row.assetId])).get(row.assetId) : undefined;
  return {
    ...heroOptions(row),
    // A file that can no longer be shown counts as none.
    asset: asset && asset.status === "ready" && !asset.brokenAt ? toAssetDTO(asset) : null,
    updatedAt: row ? row.updatedAt.toISOString() : null,
  };
}

export async function getHeroSettings(): Promise<HeroSettingsDTO> {
  const db = getDb();
  const [row] = await db.select().from(siteMedia).where(eq(siteMedia.slot, "hero"));
  return toDTO(db, row);
}

/** The page needs a picture it can lay out: an image whose size is known. */
async function assertPicture(tx: Tx, id: string): Promise<void> {
  const [asset] = await tx.select().from(mediaAssets).where(eq(mediaAssets.id, id));
  if (asset?.kind === "image" && asset.width && asset.height) return;
  throw new HttpError(422, "invalid_asset", `${asset?.originalName ?? id}: that file is not a picture with a known size.`, {
    details: { assetId: id },
  });
}

/** States the whole slot. The file it stops holding is deleted when nothing else uses it. */
export async function updateHero({ assetId, baseUpdatedAt, ...options }: HeroUpdate): Promise<HeroSettingsDTO> {
  const { hero, doomed } = await guardUnique(() =>
    transaction(async (tx) => {
      // There has to be a row to lock, or two first saves would not take turns.
      const created = await tx.insert(siteMedia).values({ slot: "hero" }).onConflictDoNothing().returning();
      const [current] = await tx.select().from(siteMedia).where(eq(siteMedia.slot, "hero")).for("update");
      // A tab left open must not undo a later save, least of all by deleting its picture.
      const now = created.length > 0 ? null : (current?.updatedAt.toISOString() ?? null);
      if (baseUpdatedAt !== undefined && baseUpdatedAt !== now) {
        throw new HttpError(409, "conflict", "This tab was changed somewhere else since you opened it.");
      }
      const held = current?.assetId ?? null;
      if (assetId && assetId !== held) {
        await claimAssets(tx, [{ id: assetId, purpose: "hero-picture" }]);
        await assertPicture(tx, assetId);
      }
      const [row] = await tx
        .update(siteMedia)
        .set({ assetId, options, updatedAt: new Date() })
        .where(eq(siteMedia.slot, "hero"))
        .returning();
      const removed = await tombstoneUnused(tx, [held !== assetId ? held : null]);
      return { hero: await toDTO(tx, row), doomed: removed };
    }),
  );
  await purgeNow(doomed);
  return hero;
}

// The plain picture slots (no options of their own), read and written together.

type Slot = SiteMediaRow["slot"];

const latest = (rows: SiteMediaRow[]): string | null =>
  rows.length ? new Date(Math.max(...rows.map((row) => row.updatedAt.getTime()))).toISOString() : null;

/** The pictures in these slots, in the order asked. */
async function slotDTO(db: Db | Tx, slots: readonly Slot[]) {
  const rows = await db.select().from(siteMedia).where(inArray(siteMedia.slot, [...slots]));
  const held = await assetsById(db, rows.flatMap((row) => (row.assetId ? [row.assetId] : [])));
  const assets = slots.map((slot) => {
    const id = rows.find((row) => row.slot === slot)?.assetId;
    const asset = id ? held.get(id) : undefined;
    // A file that can no longer be shown counts as none.
    return asset && asset.status === "ready" && !asset.brokenAt ? toAssetDTO(asset) : null;
  });
  return { assets, updatedAt: latest(rows) };
}

/** States all of these slots at once. A file they stop holding is deleted when nothing else uses it. */
async function updateSlots(
  wanted: readonly (readonly [Slot, string | null])[],
  purpose: "grade-picture" | "about-picture",
  baseUpdatedAt: string | null | undefined,
) {
  const slots = wanted.map(([slot]) => slot);
  const { saved, doomed } = await guardUnique(() =>
    transaction(async (tx) => {
      // There have to be rows to lock, or two first saves would not take turns.
      const created = await tx
        .insert(siteMedia)
        .values(slots.map((slot) => ({ slot })))
        .onConflictDoNothing()
        .returning();
      const current = await tx
        .select()
        .from(siteMedia)
        .where(inArray(siteMedia.slot, slots))
        .orderBy(asc(siteMedia.slot))
        .for("update");
      // A tab left open must not undo a later save, least of all by deleting its pictures.
      const now = latest(current.filter((row) => !created.some((c) => c.slot === row.slot)));
      if (baseUpdatedAt !== undefined && baseUpdatedAt !== now) {
        throw new HttpError(409, "conflict", "This tab was changed somewhere else since you opened it.");
      }
      const held = (slot: Slot) => current.find((row) => row.slot === slot)?.assetId ?? null;
      const fresh = wanted.flatMap(([slot, id]) => (id && id !== held(slot) ? [id] : []));
      await claimAssets(tx, fresh.map((id) => ({ id, purpose })));
      for (const id of fresh) await assertPicture(tx, id);
      const removed: (string | null)[] = [];
      const updatedAt = new Date();
      for (const [slot, id] of wanted) {
        if (held(slot) !== id) removed.push(held(slot));
        await tx.update(siteMedia).set({ assetId: id, updatedAt }).where(eq(siteMedia.slot, slot));
      }
      return { saved: await slotDTO(tx, slots), doomed: await tombstoneUnused(tx, removed) };
    }),
  );
  await purgeNow(doomed);
  return saved;
}

const GRADE = [GRADE_SLOTS.before, GRADE_SLOTS.after] as const;

const gradeDTO = ({ assets: [before, after], updatedAt }: Awaited<ReturnType<typeof slotDTO>>): GradeSettingsDTO => ({
  before: before ?? null,
  after: after ?? null,
  updatedAt,
});

export async function getGradeSettings(): Promise<GradeSettingsDTO> {
  return gradeDTO(await slotDTO(getDb(), GRADE));
}

export async function updateGrade({ beforeId, afterId, baseUpdatedAt }: GradeUpdate): Promise<GradeSettingsDTO> {
  const wanted = [
    [GRADE_SLOTS.before, beforeId],
    [GRADE_SLOTS.after, afterId],
  ] as const;
  return gradeDTO(await updateSlots(wanted, "grade-picture", baseUpdatedAt));
}

const aboutDTO = ({ assets: [asset], updatedAt }: Awaited<ReturnType<typeof slotDTO>>): AboutSettingsDTO => ({
  asset: asset ?? null,
  updatedAt,
});

export async function getAboutSettings(): Promise<AboutSettingsDTO> {
  return aboutDTO(await slotDTO(getDb(), ["about"]));
}

export async function updateAbout({ assetId, baseUpdatedAt }: AboutUpdate): Promise<AboutSettingsDTO> {
  return aboutDTO(await updateSlots([["about", assetId]], "about-picture", baseUpdatedAt));
}
