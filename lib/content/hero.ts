// The hero slot's rules, shared by the dashboard service and the public loader.
import type { SiteMediaRow } from "@/lib/db/schema";
import { heroOptionsSchema, type HeroOptions } from "./schemas";

export const DEFAULT_HERO_OPTIONS: HeroOptions = { visual: "picture", style: "cutout" };

export function heroOptions(row: SiteMediaRow | undefined): HeroOptions {
  const parsed = heroOptionsSchema.safeParse(row?.options);
  return parsed.success ? parsed.data : DEFAULT_HERO_OPTIONS;
}
