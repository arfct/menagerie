import { describe, expect, it } from "vitest";
import { crossSiteWrite, frameAncestors, framedSameSite, sessionUpgrade, withoutAmbientCookies } from "../src/framing";

// plans/66: Hatch frames Menagerie; the cookies a framed page needs are SameSite=None, and a write from another site loses them.
const ORIGIN = "https://menagerie.fyi";
const req = (method: string, headers: Record<string, string>, url = `${ORIGIN}/api/collections`) => new Request(url, { method, headers });

describe("frame-ancestors", () => {
  it("names the extensions, Hatch's production and preview origins, and localhost", () => {
    expect(frameAncestors("pkhcmlkoapoebkkppeiidhnbbhdjdffl")).toBe(
      "frame-ancestors chrome-extension://pkhcmlkoapoebkkppeiidhnbbhdjdffl safari-web-extension: https://muse.ai https://production.museai.com https://agent.meta.ai https://*.preview.museai.com https://*.preview.muse.ai http://localhost:*",
    );
  });
});

describe("cross-site writes", () => {
  it("lets reads and same-origin writes through, a framed page's own included", () => {
    expect(crossSiteWrite(req("GET", { "sec-fetch-site": "cross-site" }), ORIGIN)).toBe(false);
    expect(crossSiteWrite(req("POST", { "sec-fetch-site": "same-origin" }), ORIGIN)).toBe(false);
    expect(crossSiteWrite(req("POST", { "sec-fetch-site": "none" }), ORIGIN)).toBe(false);
    expect(crossSiteWrite(req("POST", {}), ORIGIN)).toBe(false);
    expect(crossSiteWrite(req("POST", { origin: ORIGIN }), ORIGIN)).toBe(false);
  });
  it("catches a write from another site, by Sec-Fetch-Site or, without it, Origin", () => {
    expect(crossSiteWrite(req("POST", { "sec-fetch-site": "cross-site" }), ORIGIN)).toBe(true);
    expect(crossSiteWrite(req("DELETE", { "sec-fetch-site": "same-site" }), ORIGIN)).toBe(true);
    expect(crossSiteWrite(req("PATCH", { origin: "https://muse.ai" }), ORIGIN)).toBe(true);
  });
  it("drops the session and link keys and keeps the rest", () => {
    const out = withoutAmbientCookies(req("POST", { cookie: "session=abc; lk_01ABC=key; apple_state=s; session_none=1" }));
    expect(out.headers.get("cookie")).toBe("apple_state=s; session_none=1");
    expect(withoutAmbientCookies(req("POST", { cookie: "session=abc" })).headers.get("cookie")).toBeNull();
  });
});

describe("cookies", () => {
  it("is None over https and Lax on plain http", () => {
    expect(framedSameSite(true)).toBe("None");
    expect(framedSameSite(false)).toBe("Lax");
  });
  it("re-sets an old Lax session once, on a first-party page load", () => {
    const load = (cookie: string, site = "none") => req("GET", { cookie, "sec-fetch-dest": "document", "sec-fetch-site": site }, `${ORIGIN}/collections`);
    const set = sessionUpgrade(load("session=abc"), 90)!;
    expect(set[0]).toBe("session=abc; Path=/; Max-Age=7776000; HttpOnly; Secure; SameSite=None");
    expect(set[1]).toContain("session_none=1");
    expect(sessionUpgrade(load("session=abc; session_none=1"), 90)).toBeNull();
    expect(sessionUpgrade(load("other=1"), 90)).toBeNull();
    expect(sessionUpgrade(load("session=abc", "cross-site"), 90)).toBeNull();
    expect(sessionUpgrade(req("GET", { cookie: "session=abc", "sec-fetch-dest": "document" }, "http://localhost:5173/"), 90)).toBeNull();
  });
});
