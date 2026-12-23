import { describe, expect, it } from "vitest";
import { codeStrength, policyChecklist } from "@/lib/admin/code-strength";
import { formatBytes, formatDuration, formatRelativeTime, summariseUserAgent } from "@/lib/admin/format";
import { safeNextPath } from "@/lib/admin/next-path";

describe("safeNextPath", () => {
  it("keeps dashboard paths", () => {
    expect(safeNextPath("/admin/security?tab=1")).toBe("/admin/security?tab=1");
    expect(safeNextPath("/admin")).toBe("/admin");
  });

  it.each(["//evil.example", "https://evil.example", "/admin/../x", "/admin\\evil", "/administrator", "/admin/login", "/admin/setup", "/", undefined, ["/admin/a"]])(
    "falls back for %s",
    (value) => expect(safeNextPath(value)).toBe("/admin"),
  );
});

describe("formatting", () => {
  it("formats sizes, durations, ages and devices", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(25 * 1024 * 1024)).toBe("25 MB");
    expect(formatDuration(84)).toBe("01:24");
    expect(formatDuration(3723)).toBe("1:02:03");
    const now = new Date("2026-12-23T12:00:00Z");
    expect(formatRelativeTime("2026-12-23T11:59:30Z", now)).toBe("just now");
    expect(formatRelativeTime("2026-12-23T10:00:00Z", now)).toBe("2 hours ago");
    expect(summariseUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120 Safari/537")).toBe("Chrome on macOS");
    expect(summariseUserAgent(null)).toBe("Unknown device");
  });
});

describe("access code guidance", () => {
  it("mirrors the server policy", () => {
    expect(policyChecklist("").every((rule) => rule.state === "pending")).toBe(true);
    expect(policyChecklist("123456").some((rule) => rule.state === "unmet")).toBe(true);
    expect(policyChecklist("Reel-Grade-7294").every((rule) => rule.state === "met")).toBe(true);
    const states = (code: string) => policyChecklist(code).map((rule) => rule.state);
    expect(policyChecklist("").map((rule) => rule.label).slice(0, 2)).toEqual([
      "At least 8 characters",
      "At least 10 if it is only numbers",
    ]);
    expect(states("58293174").slice(0, 3)).toEqual(["met", "unmet", "pending"]);
    expect(states("abc").slice(0, 2)).toEqual(["unmet", "pending"]);
    expect(codeStrength("").label).toBe("");
    expect(codeStrength("aaaaaaaa").label).toBe("Too weak");
    expect(codeStrength("Reel-Grade-7294").label).toBe("Strong");
  });
});
