import type { StatsOverview } from "@/lib/content/types";

type Kind = StatsOverview["storage"]["byKind"][number]["kind"];

// Fixed order and colour per group, so a slice keeps its colour as the others come and go.
const GROUPS: { label: string; color: string; kinds: Kind[] }[] = [
  { label: "Videos", color: "#E8601F", kinds: ["video"] },
  { label: "Archives", color: "#1A9FA6", kinds: ["archive"] },
  { label: "Images", color: "#8F6BF0", kinds: ["image"] },
  { label: "Documents, code & other", color: "#7C828C", kinds: ["document", "code", "other"] },
];

export function storageSlices(byKind: StatsOverview["storage"]["byKind"]) {
  return GROUPS.map(({ label, color, kinds }) => ({
    label,
    color,
    value: byKind.filter((k) => kinds.includes(k.kind)).reduce((sum, k) => sum + k.bytes, 0),
  }));
}
