import { readFileSync } from "node:fs";
import path from "node:path";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");

describe("public and dashboard stylesheets", () => {
  // Next runs one plugin instance over every CSS file, and @config changes what that instance
  // holds. So the order below is the one that matters.
  it("keeps dashboard utilities out of the public sheet", async () => {
    const plugin = tailwindcss();
    const build = async (file: string) => {
      const from = path.join(root, file);
      return (await postcss([plugin]).process(readFileSync(from, "utf8"), { from })).css;
    };
    const dashboard = await build("app/admin/admin.css");
    const site = await build("app/globals.css");
    // Used by the dashboard's small buttons and nowhere on the public site.
    expect(dashboard).toContain(".lg\\:min-h-9");
    expect(site).not.toContain(".lg\\:min-h-9");
  }, 30_000);
});
