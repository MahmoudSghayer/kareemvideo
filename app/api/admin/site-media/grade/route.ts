import { getGradeSettings, updateGrade } from "@/lib/content/admin/site-media";
import { revalidateContent } from "@/lib/content/revalidate";
import { gradeUpdateSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminRoute(async () => ({ grade: await getGradeSettings() }));

export const PUT = adminRoute(async (req) => {
  const grade = await updateGrade(await parseJson(req, gradeUpdateSchema));
  revalidateContent();
  return { grade };
});
