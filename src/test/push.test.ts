import { describe, expect, it } from "vitest";
import { deviceName, groupOf, payloadOf, PUSH_GROUPS } from "@/lib/push.server";
import { keyBytes } from "@/lib/push-client";

describe("push helpers", () => {
  it("puts every kind in a group", () => {
    for (const g of Object.values(PUSH_GROUPS)) for (const k of g.kinds) expect(PUSH_GROUPS[groupOf(k as never)].kinds).toContain(k);
    expect(groupOf("price_drop")).toBe("matches");
    expect(groupOf("enquiry")).toBe("messages");
  });
  it("keeps payloads short and links on-site", () => {
    const p = JSON.parse(payloadOf({ title: "x".repeat(200), body: "y".repeat(500), url: "https://evil.example" }));
    expect(p.title.length).toBe(80);
    expect(p.body.length).toBe(140);
    expect(p.url).toBe("/notifications");
    expect(JSON.parse(payloadOf({ title: "a", url: "/property/1" })).url).toBe("/property/1");
  });
  it("names devices", () => {
    expect(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit Safari/604")).toBe("iPhone · Safari");
    expect(deviceName("Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537")).toBe("Android · Chrome");
    expect(deviceName("Mozilla/5.0 (Windows NT 10.0) Chrome/120 Edg/120")).toBe("Windows · Edge");
  });
  it("decodes VAPID keys", () => { expect(Array.from(keyBytes("AQID"))).toEqual([1, 2, 3]); });
});
