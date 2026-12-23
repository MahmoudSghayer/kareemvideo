// What visitors actually get, from the API's publicState.
import { Badge } from "@/components/admin/ui";
import type { PublicState } from "@/lib/content/types";

export function StateBadge({ state, className }: { state: PublicState; className?: string }) {
  if (state === "live") return <Badge tone="teal" dot className={className}>Live</Badge>;
  if (state === "hidden_category") {
    return (
      <span title="Its category is switched off, so it is not on the site" className="inline-flex">
        <Badge tone="amber" icon="eyeOff" className={className}>Hidden</Badge>
      </span>
    );
  }
  if (state === "no_files") return <Badge tone="amber" className={className}>No files yet</Badge>;
  return <Badge className={className}>Draft</Badge>;
}
