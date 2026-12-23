import "server-only";
import { inArray } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { siteSettings } from "@/lib/db/schema";
import { DEFAULT_SETTINGS, type SiteSettings } from "./defaults";
import { SETTINGS_KEYS, settingsSchemas, type SettingsKey } from "./schemas";
import { repairSetting } from "./settings-repair";

export async function getSiteSettings(): Promise<SiteSettings> {
  const rows = await getDb()
    .select({ key: siteSettings.key, value: siteSettings.value })
    .from(siteSettings)
    .where(inArray(siteSettings.key, SETTINGS_KEYS));
  const settings: SiteSettings = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    const key = row.key as SettingsKey;
    Object.assign(settings, { [key]: repairSetting(key, row.value) });
  }
  return settings;
}

/** Throws a ZodError when the value is not valid for the key. */
export async function updateSetting<K extends SettingsKey>(
  key: K,
  value: unknown,
): Promise<SiteSettings> {
  const parsed: unknown = settingsSchemas[key].parse(value);
  await getDb()
    .insert(siteSettings)
    .values({ key, value: parsed })
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: { value: parsed, updatedAt: new Date() },
    });
  return getSiteSettings();
}
