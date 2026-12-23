import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

// Nothing listens on port 1, so any attempt to reach the database fails loudly.
const migrate = (env: Record<string, string>) =>
  spawnSync(
    "node_modules/.bin/tsx",
    ["--conditions=react-server", "scripts/migrate.ts", "--if-configured", "--seed"],
    {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH ?? "",
        NODE_ENV: "test",
        DATABASE_URL: "postgres://u:p@127.0.0.1:1/x",
        DIRECT_DATABASE_URL: "",
        ...env,
      },
    },
  );

describe("migrate on Vercel", () => {
  it.each(["preview", "development"])("leaves the database alone on a %s build", (target) => {
    const run = migrate({ VERCEL_ENV: target });
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("skipping migrations and seed");
    expect(run.stdout).toContain("MIGRATE_ON_PREVIEW=1");
  });

  it.each([
    ["production", { VERCEL_ENV: "production" }],
    ["a preview that opts in", { VERCEL_ENV: "preview", MIGRATE_ON_PREVIEW: "1" }],
    ["another host", {}],
  ])("still migrates for %s", (_name, env) => {
    const run = migrate(env);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("ECONNREFUSED");
  });
});
