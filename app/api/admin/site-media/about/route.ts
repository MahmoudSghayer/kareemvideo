import { getAboutSettings, updateAbout } from "@/lib/content/admin/site-media";
import { revalidateContent } from "@/lib/content/revalidate";
import { aboutUpdateSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminRoute(async () => ({ about: await getAboutSettings() }));

export const PUT = adminRoute(async (req) => {
  const about = await updateAbout(await parseJson(req, aboutUpdateSchema));
  revalidateContent();
  return { about };
});
