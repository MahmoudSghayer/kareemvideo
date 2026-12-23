import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

// Without a catch-all, unknown dashboard URLs would fall through to the public 404.
export default async function Missing() {
  await requireAdmin();
  notFound();
}
