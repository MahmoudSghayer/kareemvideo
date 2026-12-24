import "server-only";
import { eq } from "drizzle-orm";
import { getDb, type Db, type Tx } from "@/lib/db/client";
import { mediaAssets, siteMedia, type SiteMediaRow } from "@/lib/db/schema";
import { HttpError } from "@/lib/http/errors";
import { toAssetDTO } from "@/lib/storage/assets";
import { heroOptions } from "../hero";
import type { HeroUpdate } from "../schemas";
import type { HeroSettingsDTO } from "../types";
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

/** The hero needs a picture it can lay out: an image whose size is known. */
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
