import { AdminProviders } from "@/components/admin/AdminProviders";
import { AdminShell } from "@/components/admin/shell/AdminShell";
import { requireAdmin } from "@/lib/auth/guards";
import { getUploadLimits } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <AdminProviders limits={getUploadLimits()}>
      <AdminShell>{children}</AdminShell>
    </AdminProviders>
  );
}
