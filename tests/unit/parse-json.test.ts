import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseJson } from "@/lib/http/admin-route";

describe("parseJson", () => {
  it("stops reading once the body passes the limit", async () => {
    let pulled = 0;
    const body = new ReadableStream({
      pull(controller) {
        if (++pulled > 5000) controller.close();
        else controller.enqueue(new Uint8Array(1024));
      },
    });
    const request = new NextRequest("http://localhost/x", {
      method: "POST",
      body,
      duplex: "half",
    } as ConstructorParameters<typeof NextRequest>[1]);
    await expect(parseJson(request, z.unknown())).rejects.toMatchObject({
      status: 413,
      code: "body_too_large",
    });
    expect(pulled).toBeLessThan(1100);
  });
});
