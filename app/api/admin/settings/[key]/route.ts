import { z } from "zod";
import { notFound } from "@/lib/content/admin/common";
import { revalidateContent } from "@/lib/content/revalidate";
import { isSettingsKey, settingsSchemas } from "@/lib/content/schemas";
import { updateSetting } from "@/lib/content/settings";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PUT = adminRoute<{ key: string }>(async (req, { params }) => {
  const { key } = params;
  if (!isSettingsKey(key)) throw notFound("setting");
  // Validated as `{ value }` so field errors are reported as `value.…`.
  const schema: z.ZodType = settingsSchemas[key];
  const { value, baseVersion } = await parseJson(
    req,
    z.object({ value: schema, baseVersion: z.string().optional() }),
  );
  const saved = await updateSetting(key, value, baseVersion);
  revalidateContent();
  return saved;
});
