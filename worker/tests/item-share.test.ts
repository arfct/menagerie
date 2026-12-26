import { describe, expect, it } from "vitest";
import { keyLanding } from "../app/lib/cookies.server";
import { aboutOf, collectionHead, itemShareHead } from "../app/lib/meta";
import { itemShareUrl } from "../app/lib/share";
import type { Collection, Entity } from "../app/lib/types";
import rope from "../../renderers/tests/fixtures/rope-dream-cast.json";

// Sharing one item (a Recast sent over iMessage): the address the Share
// button sends, and the preview tags the page at that address carries.

const ORIGIN = "https://menagerie.fyi";
const CANONICAL = `${ORIGIN}/@ty/recasts`;
const CID = "01M7GWKV6XZ4A6XBGT5BQ3FMMB";
const EID = "01M7GWKVZS2SMXARPND7YV3FEJ";
const SEG = `rope-recast-${EID.toLowerCase()}`;

const recast = { id: EID, media_type: "application/ld+json", subtype: "DreamCast", title: "Rope, recast", body: JSON.stringify(rope), preview_url: null } as unknown as Entity;

function collectionWith(madeBy: { handle: string; display_name: string } | null, image: string | null = null) {
  return { id: CID, title: "Recasts", items: [{ id: "item", entity: recast, made_by: madeBy, image }] } as unknown as Collection;
}

describe("itemShareUrl", () => {
  it("is the item's page in the collection when no key is needed, its title before its id", () => {
    expect(itemShareUrl({ canonical: CANONICAL, entityId: EID, title: "Rope, recast" })).toBe(`${CANONICAL}/e/${SEG}`);
    expect(itemShareUrl({ canonical: CANONICAL, entityId: EID })).toBe(`${CANONICAL}/e/${EID.toLowerCase()}`);
  });

  it("carries the link key when access is by link", () => {
    const link = `${CANONICAL}?key=abc-123`;
    expect(itemShareUrl({ canonical: CANONICAL, entityId: EID, title: "Rope, recast", link })).toBe(`${CANONICAL}/e/${SEG}?key=abc-123`);
    expect(itemShareUrl({ canonical: CANONICAL, entityId: EID, title: "Rope, recast", token: "from-visit" })).toBe(`${CANONICAL}/e/${SEG}?key=from-visit`);
    expect(itemShareUrl({ canonical: CANONICAL, entityId: EID, token: "k" })).toBe(`${CANONICAL}/e/${EID.toLowerCase()}?key=k`);
  });
});

describe("itemShareHead", () => {
  const tag = (head: { meta: Record<string, string>[] }, key: string) => head.meta.filter((m) => m.property === key || m.name === key).map((m) => m.content);

  it("reads the work a Recast is about", () => {
    const about = aboutOf(recast);
    expect(about.name).toBe("Rope");
    expect(about.line).toBe("Rope (1948), directed by Alfred Hitchcock");
    expect(about.image).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/Special:FilePath\/Rope_Film_Poster\.jpg/);
  });

  it("gives the poster, the maker and the item's own address", () => {
    const head = itemShareHead(recast, [{ loaderData: { collection: collectionWith({ handle: "ty", display_name: "Ty" }), canonical: CANONICAL, token: null } }]);
    expect(tag(head, "og:title")).toEqual(["Rope, recast"]);
    expect(tag(head, "og:description")).toEqual(["Recast by Ty. Rope (1948), directed by Alfred Hitchcock"]);
    expect(tag(head, "og:url")).toEqual([`${CANONICAL}/e/${SEG}`]);
    expect(tag(head, "og:image")).toEqual([aboutOf(recast).image]);
    expect(tag(head, "og:image:alt")).toEqual(["Rope poster"]);
  });

  it("prefers the item's own picture to the poster", () => {
    const head = itemShareHead(recast, [{ loaderData: { collection: collectionWith(null, "https://example.com/mine.jpg"), canonical: CANONICAL, token: "k" } }]);
    expect(tag(head, "og:image")).toEqual(["https://example.com/mine.jpg"]);
    expect(tag(head, "og:image:alt")).toEqual(["Rope, recast"]);
    expect(tag(head, "og:url")).toEqual([`${CANONICAL}/e/${SEG}?key=k`]);
  });
});

describe("collectionHead", () => {
  const url = (token: string | null) => {
    const c = { id: CID, title: "Recasts", description: null, item_count: 1, owner: { handle: "ty" }, previews: [], visibility: "link" } as unknown as Collection;
    return collectionHead({ collection: c, canonical: CANONICAL, token }).meta.find((m) => m.property === "og:url")?.content;
  };
  it("names an address that opens: with the key when it was opened by link", () => {
    expect(url("k")).toBe(`${CANONICAL}?key=k`);
    expect(url(null)).toBe(CANONICAL);
  });
});

describe("keyLanding", () => {
  const at = (cookie?: string) => new Request(`${ORIGIN}/@ty/recasts`, { headers: cookie ? { cookie } : {} });
  const base = { collectionId: CID, admin: false, path: "/@ty/recasts", key: "k" };

  it("sets the cookie and moves the key to ?token=, keeping the rest of the query", () => {
    const next = keyLanding(at(), { ...base, search: "?key=k&view=grid", exchanged: false });
    expect(next?.href).toBe("/@ty/recasts?view=grid&token=k");
    expect(next?.cookie).toMatch(new RegExp(`^lk_${CID}=k; .*HttpOnly; SameSite=None; Secure$`));
  });

  it("moves to the clean address once the cookie comes back", () => {
    expect(keyLanding(at(`lk_${CID}=k`), { ...base, search: "?view=grid&token=k", exchanged: true })).toEqual({ href: "/@ty/recasts?view=grid", cookie: null });
  });

  it("stays for a reader that keeps no cookies, so a crawler reads the page", () => {
    expect(keyLanding(at(), { ...base, search: "?token=k", exchanged: true })).toBeNull();
  });

  it("replaces the cookie of a key since regenerated", () => {
    expect(keyLanding(at(`lk_${CID}=old`), { ...base, search: "?key=k", exchanged: false })?.cookie).toContain(`lk_${CID}=k;`);
  });

  it("gives an admin the clean address and no cookie", () => {
    expect(keyLanding(at(), { ...base, admin: true, search: "?key=k", exchanged: false })).toEqual({ href: "/@ty/recasts", cookie: null });
  });
});
