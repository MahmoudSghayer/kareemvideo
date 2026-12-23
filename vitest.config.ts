import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  resolve: {
    alias: { "@": path("."), "server-only": path("./tests/stubs/server-only.ts") },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    // The integration and HTTP suites share the S3 server and the login_attempts table.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
