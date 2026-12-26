import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb, type Db, type Tx } from "@/lib/db/client";
import { clients, type ClientRow } from "@/lib/db/schema";
import { toAssetDTO } from "@/lib/storage/assets";
import type { ClientCreate, ClientUpdate } from "../schemas";
import type { ClientDTO } from "../types";
import {
  assetsById,
  claimAssets,
  guardUnique,
  nextSortOrder,
  notFound,
  purgeNow,
  reorderRows,
  tombstoneUnused,
  transaction,
} from "./common";

const order = [asc(clients.sortOrder), asc(clients.createdAt), asc(clients.id)];

async function toDTOs(db: Db | Tx, rows: ClientRow[]): Promise<ClientDTO[]> {
  const assets = await assetsById(
    db,
    rows.map((r) => r.logoAssetId),
  );
  return rows.map((row) => {
    const asset = row.logoAssetId ? assets.get(row.logoAssetId) : undefined;
    const logo = asset ? toAssetDTO(asset) : null;
    return {
      id: row.id,
      name: row.name,
      industry: row.industry,
      url: row.url,
      logo,
      logoPath: row.logoPath,
      logoUrl: logo?.url ?? row.logoPath,
      logoStyle: row.logoStyle,
      wallHeight: row.wallHeight,
      marqueeHeight: row.marqueeHeight,
      showInWall: row.showInWall,
      showInMarquee: row.showInMarquee,
      sortOrder: row.sortOrder,
    };
  });
}

const toDTO = async (db: Db | Tx, row: ClientRow) => (await toDTOs(db, [row]))[0] as ClientDTO;

export async function listClients(): Promise<ClientDTO[]> {
  const db = getDb();
  return toDTOs(
    db,
    await db
      .select()
      .from(clients)
      .orderBy(...order),
  );
}

export async function createClient(input: ClientCreate): Promise<ClientDTO> {
  return guardUnique(() =>
    transaction(async (tx) => {
      if (input.logoAssetId) {
        await claimAssets(tx, [{ id: input.logoAssetId, purpose: "client-logo" }]);
      }
      const [row] = await tx
        .insert(clients)
        .values({ ...input, sortOrder: await nextSortOrder(tx, clients, "end") })
        .returning();
      return toDTO(tx, row as ClientRow);
    }),
  );
}

export async function updateClient(id: string, input: ClientUpdate): Promise<ClientDTO> {
  const { client, doomed } = await guardUnique(() =>
    transaction(async (tx) => {
      const [current] = await tx.select().from(clients).where(eq(clients.id, id)).for("update");
      if (!current) throw notFound("client");
      if (input.logoAssetId && input.logoAssetId !== current.logoAssetId) {
        await claimAssets(tx, [{ id: input.logoAssetId, purpose: "client-logo" }]);
      }
      const [row] = await tx
        .update(clients)
        .set({ ...input, updatedAt: new Date() })
        .where(eq(clients.id, id))
        .returning();
      const replaced =
        input.logoAssetId !== undefined && input.logoAssetId !== current.logoAssetId;
      const removed = await tombstoneUnused(tx, [replaced ? current.logoAssetId : null]);
      return { client: await toDTO(tx, row as ClientRow), doomed: removed };
    }),
  );
  await purgeNow(doomed);
  return client;
}

export async function deleteClient(id: string): Promise<void> {
  const doomed = await transaction(async (tx) => {
    const [row] = await tx.delete(clients).where(eq(clients.id, id)).returning();
    if (!row) throw notFound("client");
    return tombstoneUnused(tx, [row.logoAssetId]);
  });
  await purgeNow(doomed);
}

export async function reorderClients(ids: string[]): Promise<void> {
  await transaction((tx) => reorderRows(tx, clients, order, ids));
}
