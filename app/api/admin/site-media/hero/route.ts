import { getHeroSettings, updateHero } from "@/lib/content/admin/site-media";
import { revalidateContent } from "@/lib/content/revalidate";
import { heroUpdateSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminRoute(async () => ({ hero: await getHeroSettings() }));

export const PUT = adminRoute(async (req) => {
  const hero = await updateHero(await parseJson(req, heroUpdateSchema));
  revalidateContent();
  return { hero };
});
