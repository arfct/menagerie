import { describe, expect, it } from "vitest";
import { aboutOf, itemShareHead } from "../app/lib/meta";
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
const CSEG = `recasts-${CID.toLowerCase()}`;

const recast = { id: EID, media_type: "application/ld+json", subtype: "DreamCast", title: "Rope, recast", body: JSON.stringify(rope), preview_url: null } as unknown as Entity;

function collectionWith(madeBy: { handle: string; display_name: string } | null, image: string | null = null) {
  return { id: CID, title: "Recasts", items: [{ id: "item", entity: recast, made_by: madeBy, image }] } as unknown as Collection;
}

describe("itemShareUrl", () => {
  it("is the item's page in the collection when no key is needed, its title before its id", () => {
    expect(itemShareUrl({ canonical: CANONICAL, collectionId: CID, entityId: EID, title: "Rope, recast" })).toBe(`${CANONICAL}/e/${SEG}`);
    expect(itemShareUrl({ canonical: CANONICAL, collectionId: CID, entityId: EID })).toBe(`${CANONICAL}/e/${EID.toLowerCase()}`);
  });

  it("carries the link key through the permanent form when access is by link", () => {
    const link = `${ORIGIN}/c/${CID}?key=abc-123`;
    expect(itemShareUrl({ canonical: CANONICAL, collectionId: CID, collectionTitle: "Recasts", entityId: EID, title: "Rope, recast", link })).toBe(`${ORIGIN}/c/${CSEG}/e/${SEG}?key=abc-123`);
    expect(itemShareUrl({ canonical: CANONICAL, collectionId: CID, collectionTitle: "Recasts", entityId: EID, title: "Rope, recast", token: "from-visit" })).toBe(`${ORIGIN}/c/${CSEG}/e/${SEG}?key=from-visit`);
    expect(itemShareUrl({ canonical: CANONICAL, collectionId: CID, entityId: EID, token: "k" })).toBe(`${ORIGIN}/c/${CID.toLowerCase()}/e/${EID.toLowerCase()}?key=k`);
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
    expect(tag(head, "og:url")).toEqual([`${ORIGIN}/c/${CSEG}/e/${SEG}?key=k`]);
  });
});
