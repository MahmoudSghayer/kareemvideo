import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { siteSettings } from "@/lib/db/schema";
import { HttpError } from "@/lib/http/errors";
import { DEFAULT_SETTINGS, type SiteSettings } from "./defaults";
import { SETTINGS_KEYS, settingsSchemas, type SettingsKey } from "./schemas";
import { repairSetting } from "./settings-repair";

export type SettingsVersions = Record<SettingsKey, string>;

export interface VersionedSettings {
  settings: SiteSettings;
  versions: SettingsVersions;
}

const NEVER_SAVED = "0";
const versionColumn = sql<string>`extract(epoch from ${siteSettings.updatedAt})::text`;
// Later than the last write even if the clock has not moved, so two writes never share a version.
const nextUpdatedAt = sql`greatest(clock_timestamp(), ${siteSettings.updatedAt} + interval '1 microsecond')`;

/** Values and versions come from one read, so a version always matches the value beside it. */
export async function getSiteSettingsWithVersions(): Promise<VersionedSettings> {
  const rows = await getDb()
    .select({ key: siteSettings.key, value: siteSettings.value, version: versionColumn })
    .from(siteSettings)
    .where(inArray(siteSettings.key, SETTINGS_KEYS));
  const settings: SiteSettings = { ...DEFAULT_SETTINGS };
  const versions = Object.fromEntries(
    SETTINGS_KEYS.map((key) => [key, NEVER_SAVED]),
  ) as SettingsVersions;
  for (const row of rows) {
    const key = row.key as SettingsKey;
    Object.assign(settings, { [key]: repairSetting(key, row.value) });
    versions[key] = row.version;
  }
  return { settings, versions };
}

export async function getSiteSettings(): Promise<SiteSettings> {
  return (await getSiteSettingsWithVersions()).settings;
}

/** One statement, so of two saves naming the same version only one can write. */
async function writeIfUnchanged(key: SettingsKey, value: unknown, baseVersion: string) {
  const db = getDb();
  const written =
    baseVersion === NEVER_SAVED
      ? await db
          .insert(siteSettings)
          .values({ key, value })
          .onConflictDoNothing()
          .returning({ key: siteSettings.key })
      : await db
          .update(siteSettings)
          .set({ value, updatedAt: nextUpdatedAt })
          .where(and(eq(siteSettings.key, key), eq(versionColumn, baseVersion)))
          .returning({ key: siteSettings.key });
  if (written.length === 0) {
    throw new HttpError(409, "conflict", "This tab was changed somewhere else since you opened it.");
  }
}

/**
 * Throws a ZodError when the value is not valid for the key, and a 409 when `baseVersion` is
 * given and the group has been written since.
 */
export async function updateSetting<K extends SettingsKey>(
  key: K,
  value: unknown,
  baseVersion?: string,
): Promise<VersionedSettings> {
  const parsed: unknown = settingsSchemas[key].parse(value);
  if (baseVersion === undefined) {
    await getDb()
      .insert(siteSettings)
      .values({ key, value: parsed })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: { value: parsed, updatedAt: nextUpdatedAt },
      });
  } else {
    await writeIfUnchanged(key, parsed, baseVersion);
  }
  return getSiteSettingsWithVersions();
}
