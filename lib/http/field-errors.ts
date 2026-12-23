import type { ZodError } from "zod";

type Issue = ZodError["issues"][number];

/** The validator's own wording. A message a schema sets itself does not start like this. */
const DEFAULT_LIMIT_MESSAGE = /^Too (big|small):/;

const counted = (n: number | bigint, unit: string) => `${n} ${unit}${Number(n) === 1 ? "" : "s"}`;

/** A limit a person can hit, said the way the rest of the product says things. */
function limitMessage(issue: Issue): string | null {
  if (issue.code !== "too_big" && issue.code !== "too_small") return null;
  if (!DEFAULT_LIMIT_MESSAGE.test(issue.message)) return null;
  const big = issue.code === "too_big";
  const limit = issue.code === "too_big" ? issue.maximum : issue.minimum;
  switch (issue.origin) {
    case "string":
      return big
        ? `Keep this to ${counted(limit, "character")} or fewer.`
        : `Use at least ${counted(limit, "character")}.`;
    case "array":
    case "set":
      return big
        ? `Keep this to ${counted(limit, "item")} or fewer.`
        : `Add at least ${counted(limit, "item")}.`;
    case "number":
    case "int":
    case "bigint":
      if (issue.inclusive === false) return `Enter a number ${big ? "below" : "above"} ${limit}.`;
      return `Enter ${limit} or ${big ? "less" : "more"}.`;
    default:
      return null;
  }
}

/** Messages by dotted field path; `_` is the body itself. */
export function fieldErrors(error: ZodError): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_";
    (fields[key] ??= []).push(limitMessage(issue) ?? issue.message);
  }
  return fields;
}
