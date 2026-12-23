import type { Metadata } from "next";
import "./admin.css";

export const metadata: Metadata = {
  title: { template: "%s · KA Studio", default: "KA Studio" },
  robots: { index: false, follow: false },
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-admin="" data-admin-root="" className="font-archivo text-ink">
      {children}
    </div>
  );
}
