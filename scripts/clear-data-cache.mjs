// Run before `next build`. A server started from the build would otherwise find entries an earlier
// build or server left on disk, and hand out one outdated answer. The compiler cache stays.
import { rmSync } from "node:fs";

rmSync(new URL("../.next/cache/fetch-cache", import.meta.url), { recursive: true, force: true });
