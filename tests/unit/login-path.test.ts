import { describe, expect, it } from "vitest";
import { loginPathFor } from "@/lib/auth/return-path";

describe("loginPathFor", () => {
  it("carries a dashboard screen and its query", () => {
    expect(loginPathFor("/admin/files?q=a%20b")).toBe(
      "/admin/login?next=%2Fadmin%2Ffiles%3Fq%3Da%2520b",
    );
  });

  it.each([null, "", "/admin", "/", "/downloads", "/admin/../downloads", "//evil.example",
    "https://evil.example/admin", "/admin/login?next=%2Fadmin%2Ffiles"])(
    "carries nothing for %j",
    (path) => {
      expect(loginPathFor(path)).toBe("/admin/login");
    },
  );
});
