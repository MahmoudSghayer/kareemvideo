import "./env";
import { describeError } from "@/lib/http/describe-error";
import { applyBucketCors } from "@/lib/storage/assets";
import { CorsNotPermittedError } from "@/lib/storage/errors";
import { normaliseOrigin } from "@/lib/storage/origins";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const origins = args.map(normaliseOrigin);
  if (args.length === 0 || origins.some((o) => o === null)) {
    throw new Error("Usage: npm run r2:cors -- https://example.com [more origins]");
  }
  await applyBucketCors(origins as string[]);
  console.log(`CORS applied to both buckets for: ${origins.join(", ")}`);
}

main().catch((error) => {
  if (error instanceof CorsNotPermittedError) {
    console.error(error.message);
    console.log(JSON.stringify(error.corsRules, null, 2));
  } else {
    console.error(describeError(error).split("\n")[0]);
  }
  process.exitCode = 1;
});
