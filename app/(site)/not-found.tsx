import type { Metadata } from "next";
import { MissingScene } from "@/components/MissingScene";
import { translate } from "@/lib/i18n";

export const metadata: Metadata = { title: translate("en", "nf_title") };

export default function NotFound() {
  return <MissingScene />;
}
