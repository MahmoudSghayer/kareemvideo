// Plain module: turns a stored settings row, possibly written by an older version, into a valid one.
import { DEFAULT_SETTINGS, type SiteSettings } from "./defaults";
import { settingsSchemas, type SettingsKey } from "./schemas";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Fills fields the stored object lacks from the default, at any depth; arrays are kept as stored. */
function fill(fallback: unknown, stored: unknown): unknown {
  if (!isObject(fallback) || !isObject(stored)) return stored;
  const merged: Record<string, unknown> = { ...stored };
  for (const [key, value] of Object.entries(fallback)) {
    merged[key] = key in stored ? fill(value, stored[key]) : value;
  }
  return merged;
}

export function repairSetting<K extends SettingsKey>(key: K, stored: unknown): SiteSettings[K] {
  const schema = settingsSchemas[key];
  const fallback: unknown = DEFAULT_SETTINGS[key];
  const parse = (value: unknown) => schema.safeParse(value);
  const result = (value: unknown) => value as SiteSettings[K];

  if (key === "textOverrides") {
    const entries = isObject(stored) ? Object.entries(stored) : [];
    // Keys that have since left the dictionary are dropped without losing the rest.
    const valid = entries.filter(([k, v]) => parse({ [k]: v }).success);
    return result(parse(Object.fromEntries(valid)).data ?? fallback);
  }

  const whole = parse(isObject(fallback) ? fill(fallback, stored) : stored);
  if (whole.success) return result(whole.data);
  if (!isObject(fallback) || !isObject(stored)) return result(fallback);

  // Keep every field that is valid on its own.
  let candidate: Record<string, unknown> = { ...fallback };
  for (const field of Object.keys(fallback)) {
    if (!(field in stored)) continue;
    const trial = { ...candidate, [field]: fill(fallback[field], stored[field]) };
    if (parse(trial).success) candidate = trial;
  }
  return result(parse(candidate).data ?? fallback);
}
