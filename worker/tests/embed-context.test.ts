import { describe, expect, it } from "vitest";
import { collectionView, EMBED_MESSAGE_TYPE, embedItems, embedMessage, embedTarget, isEmbeddedWebView, itemView, oneLine, personView, plainText, searchView, type Placement } from "../app/lib/embedContext";
import { isFramed, isSignInPath, opensOutside } from "../app/lib/framed";
import { EMBED_HOSTS, frameAncestors, isEmbedHost } from "../src/framing";

// plans/67: what a page tells an embedding host, and to whom. The hosts come
// from the same list as frame-ancestors (src/framing.ts), so these cases are
// built from that list rather than naming any host.

const exact = EMBED_HOSTS.filter((s) => !s.includes("*"));
const wildcard = EMBED_HOSTS.filter((s) => s.includes("://*.")).map((s) => s.replace("://*.", "://"));

describe("the embedding hosts", () => {
  it("are the frame-ancestors after the extensions", () => {
    expect(frameAncestors("x").endsWith(EMBED_HOSTS.join(" "))).toBe(true);
    expect(exact.length).toBeGreaterThan(0);
    expect(wildcard.length).toBeGreaterThan(0);
  });

  it("match each exact origin, and nothing near it", () => {
    for (const o of exact) {
      expect(isEmbedHost(o)).toBe(true);
      expect(isEmbedHost(`${o}:8443`)).toBe(false);
      expect(isEmbedHost(o.replace("https://", "http://"))).toBe(false);
      expect(isEmbedHost(o.replace("://", "://evil."))).toBe(false);
      expect(isEmbedHost(`${o}.evil.example`)).toBe(false);
    }
  });

  it("match any subdomain of a wildcard source, but not the bare domain or a look-alike", () => {
    for (const base of wildcard) {
      expect(isEmbedHost(base.replace("://", "://pr-123."))).toBe(true);
      expect(isEmbedHost(base.replace("://", "://a.b."))).toBe(true);
      expect(isEmbedHost(base)).toBe(false);
      expect(isEmbedHost(base.replace("://", "://pr-123x"))).toBe(false);
      expect(isEmbedHost(base.replace("://", "://pr-123.") + ".evil.example")).toBe(false);
    }
  });

  it("match localhost on any port over http, and nothing else local", () => {
    expect(isEmbedHost("http://localhost:3000")).toBe(true);
    expect(isEmbedHost("http://localhost:5281")).toBe(true);
    expect(isEmbedHost("https://localhost:3000")).toBe(false);
    expect(isEmbedHost("http://127.0.0.1:3000")).toBe(false);
    expect(isEmbedHost("http://localhost.evil.example:3000")).toBe(false);
  });

  it("leave out the extensions and anything that isn't an origin", () => {
    expect(isEmbedHost("chrome-extension://pkhcmlkoapoebkkppeiidhnbbhdjdffl")).toBe(false);
    expect(isEmbedHost("safari-web-extension://abc")).toBe(false);
    expect(isEmbedHost("null")).toBe(false);
    expect(isEmbedHost("")).toBe(false);
    expect(isEmbedHost(`${exact[0]}/path`)).toBe(false);
  });
});

const SELF = "https://menagerie.fyi";
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IOS_WEBVIEW = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const ANDROID_WEBVIEW = "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0 Mobile Safari/537.36";
const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const place = (p: Partial<Placement>): Placement => ({ framed: true, ancestor: null, referrer: "", remembered: null, self: SELF, userAgent: CHROME, ownApp: false, ...p });

describe("where the message goes", () => {
  it("framed, to the framing host's exact origin", () => {
    expect(embedTarget(place({ ancestor: exact[0]! }))).toBe(exact[0]);
    expect(embedTarget(place({ referrer: "http://localhost:3000/harness.html" }))).toBe("http://localhost:3000");
  });

  it("framed by anyone else, nowhere", () => {
    expect(embedTarget(place({ ancestor: "https://evil.example" }))).toBeNull();
    expect(embedTarget(place({ ancestor: "chrome-extension://pkhcmlkoapoebkkppeiidhnbbhdjdffl" }))).toBeNull();
    expect(embedTarget(place({ referrer: "https://evil.example/" }))).toBeNull();
    expect(embedTarget(place({}))).toBeNull();
  });

  it("prefers the browser's ancestor over the referrer", () => {
    expect(embedTarget(place({ ancestor: "https://evil.example", referrer: `${exact[0]}/` }))).toBeNull();
  });

  it("after a reload inside the frame, to the host remembered for the tab", () => {
    expect(embedTarget(place({ referrer: `${SELF}/saved`, remembered: exact[0]! }))).toBe(exact[0]);
    expect(embedTarget(place({ remembered: "https://evil.example" }))).toBeNull();
  });

  it("not framed: to itself in an app's WebView, never in a browser tab or Menagerie's own apps", () => {
    expect(embedTarget(place({ framed: false, userAgent: IOS_WEBVIEW }))).toBe(SELF);
    expect(embedTarget(place({ framed: false, userAgent: ANDROID_WEBVIEW }))).toBe(SELF);
    expect(embedTarget(place({ framed: false, userAgent: SAFARI }))).toBeNull();
    expect(embedTarget(place({ framed: false, userAgent: CHROME }))).toBeNull();
    expect(embedTarget(place({ framed: false, userAgent: IOS_WEBVIEW, ownApp: true }))).toBeNull();
  });

  it("tells a WebView from a browser by its user agent", () => {
    expect(isEmbeddedWebView(IOS_WEBVIEW)).toBe(true);
    expect(isEmbeddedWebView(ANDROID_WEBVIEW)).toBe(true);
    expect(isEmbeddedWebView(SAFARI)).toBe(false);
    expect(isEmbeddedWebView(CHROME)).toBe(false);
  });
});

describe("the limits", () => {
  it("keeps titles and names to one line of 200", () => {
    expect(oneLine("  Coffee\n\tspots \u2028 in\u0000town  ")).toBe("Coffee spots in town");
    expect(Array.from(oneLine("é".repeat(300))).length).toBe(200);
    // A pair is never split: 199 letters and an emoji are 200 code points.
    expect(oneLine(`${"a".repeat(199)}😀😀`)).toBe(`${"a".repeat(199)}😀`);
    expect(oneLine(42)).toBe("");
  });

  it("keeps the selection as plain text of 2,000, and blank as nothing", () => {
    expect(plainText("line one\r\nline two\u0007")).toBe("line one\nline two");
    expect(plainText("x".repeat(2500)).length).toBe(2000);
    expect(plainText("  \n ")).toBe("");
  });

  it("drops bad tokens and repeats, and keeps 20 items", () => {
    const items = embedItems([
      { id: "01J0000000000000000000000A", type: "item", name: "A\nthing" },
      { id: "01J0000000000000000000000A", type: "item", name: "again" },
      { id: "has space", type: "item", name: "bad id" },
      { id: "ok", type: "bad/type", name: "bad type" },
      { id: "x".repeat(101), type: "item" },
      { id: "plain", type: "entity", name: "" },
      ...Array.from({ length: 30 }, (_, i) => ({ id: `id-${i}`, type: "item", name: `n${i}` })),
    ]);
    expect(items.length).toBe(20);
    expect(items[0]).toEqual({ id: "01J0000000000000000000000A", type: "item", name: "A thing" });
    expect(items[1]).toEqual({ id: "plain", type: "entity" });
    expect(items.every((i) => /^[A-Za-z0-9_.:-]{1,100}$/.test(i.id) && /^[A-Za-z0-9_.:-]{1,100}$/.test(i.type))).toBe(true);
  });
});

describe("the message", () => {
  it("carries the type and the URL, and leaves out what is empty", () => {
    expect(embedMessage("https://menagerie.fyi/saved", null, "")).toEqual({ type: EMBED_MESSAGE_TYPE, url: "https://menagerie.fyi/saved" });
    expect(EMBED_MESSAGE_TYPE).toBe("embed:context");
  });

  it("carries the title, the selection and the items", () => {
    const m = embedMessage("https://menagerie.fyi/@ada/coffee", { title: "Coffee", items: [{ id: "c1", type: "collection", name: "Coffee" }] }, "espresso");
    expect(m).toEqual({ type: EMBED_MESSAGE_TYPE, url: "https://menagerie.fyi/@ada/coffee", title: "Coffee", selection: "espresso", items: [{ id: "c1", type: "collection", name: "Coffee" }] });
  });
});

describe("what each page reports", () => {
  const things = Array.from({ length: 30 }, (_, i) => ({ id: `item-${i}`, name: `Thing ${i}` }));

  it("a collection: its title as narrowed, itself, then its first 19 things in order", () => {
    const v = collectionView({ id: "c1", name: "Coffee" }, things, ["#espresso", null]);
    expect(v.title).toBe("Coffee · #espresso");
    expect(v.items?.length).toBe(20);
    expect(v.items?.[0]).toEqual({ id: "c1", type: "collection", name: "Coffee" });
    expect(v.items?.[1]).toEqual({ id: "item-0", type: "item", name: "Thing 0" });
    expect(collectionView({ id: "s1", name: "", saved: true }, []).title).toBe("Saved");
  });

  it("the open item: the item, its collection, the thing; by address the thing first", () => {
    const v = itemView({ entityId: "e1", itemId: "i1", name: "Blue Bottle" }, { id: "c1", name: "Coffee" }, "links");
    expect(v.title).toBe("Blue Bottle · Coffee · Links");
    expect(v.items?.map((i) => i.type)).toEqual(["item", "collection", "entity"]);
    expect(itemView({ entityId: "e1", itemId: null, name: "Blue Bottle" }, { id: "c1", name: "Coffee" }, "details").items?.map((i) => i.type)).toEqual(["entity", "collection"]);
  });

  it("a person by handle, and search by its query", () => {
    expect(personView({ handle: "ada", name: "Ada Yonath" }, [{ id: "c1", name: "Coffee" }])).toEqual({
      title: "Ada Yonath (@ada)",
      items: [{ id: "ada", type: "person", name: "Ada Yonath" }, { id: "c1", type: "collection", name: "Coffee" }],
    });
    expect(searchView("tea", [], [{ id: "e1", name: "Oolong" }])).toEqual({ title: "Search: tea", items: [{ id: "e1", type: "entity", name: "Oolong" }] });
  });
});

describe("links inside a frame", () => {
  it("open another site or sign-in in a new tab, and keep the rest in the frame", () => {
    expect(opensOutside(new URL("https://maps.example/place"), SELF)).toBe(true);
    expect(opensOutside(new URL(`${SELF}/login?next=/saved`), SELF)).toBe(true);
    expect(opensOutside(new URL(`${SELF}/api/auth/google?next=/`), SELF)).toBe(true);
    expect(opensOutside(new URL(`${SELF}/@ada/coffee`), SELF)).toBe(false);
    expect(opensOutside(new URL("mailto:ada@example.com"), SELF)).toBe(false);
    expect(isSignInPath("/login")).toBe(true);
    expect(isSignInPath("/logout")).toBe(false);
  });

  it("are not framed on the server", () => {
    expect(isFramed()).toBe(typeof window !== "undefined" && window.parent !== window);
  });
});
