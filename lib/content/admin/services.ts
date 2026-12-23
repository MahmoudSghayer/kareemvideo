import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { services, type ServiceRow } from "@/lib/db/schema";
import type { ServiceCreate, ServiceUpdate } from "../schemas";
import type { ServiceDTO } from "../types";
import { nextSortOrder, notFound, reorderRows, transaction } from "./common";

const order = [asc(services.sortOrder), asc(services.createdAt), asc(services.id)];

const toDTO = (row: ServiceRow): ServiceDTO => ({
  id: row.id,
  title: row.title,
  description: row.description,
  titleAr: row.titleAr,
  descriptionAr: row.descriptionAr,
  isVisible: row.isVisible,
  sortOrder: row.sortOrder,
});

export async function listServices(): Promise<ServiceDTO[]> {
  const rows = await getDb()
    .select()
    .from(services)
    .orderBy(...order);
  return rows.map(toDTO);
}

export async function createService(input: ServiceCreate): Promise<ServiceDTO> {
  return transaction(async (tx) => {
    const [row] = await tx
      .insert(services)
      .values({ ...input, sortOrder: await nextSortOrder(tx, services, "end") })
      .returning();
    return toDTO(row as ServiceRow);
  });
}

export async function updateService(id: string, input: ServiceUpdate): Promise<ServiceDTO> {
  const [row] = await getDb()
    .update(services)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(services.id, id))
    .returning();
  if (!row) throw notFound("service");
  return toDTO(row);
}

export async function deleteService(id: string): Promise<void> {
  const rows = await getDb()
    .delete(services)
    .where(eq(services.id, id))
    .returning({ id: services.id });
  if (rows.length === 0) throw notFound("service");
}

export async function reorderServices(ids: string[]): Promise<void> {
  await transaction((tx) => reorderRows(tx, services, order, ids));
}
