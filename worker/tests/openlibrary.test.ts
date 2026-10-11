import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { bookCandidate, coverUrl, fieldsFromSearchDoc, isbnOf, parseOpenLibraryUrl, pickIsbn } from "../src/resolvers/openlibrary";
import { resolveHint, sniffSubtype } from "../src/resolvers";
import { LD_JSON } from "../src/entities/types";
import { describe as describeEntity } from "@menagerie/spec/catalog";

// Books from Open Library (plans/42, 2): a name searches, an ISBN or an
// openlibrary.org link looks up the edition or the work, the cover comes
// from covers.openlibrary.org, and a repeated query is cached for a day.

const SEARCH = { numFound: 2, docs: [
  { title: "Dune", author_name: ["Frank Herbert"], first_publish_year: 1965, isbn: ["0441013597", "9780441013593", "9780340960196"], key: "/works/OL893415W", cover_i: 12345 },
  { title: "Dune Messiah", author_name: ["Frank Herbert"], first_publish_year: 1969, isbn: ["9780441172696"], key: "/works/OL893416W", cover_i: 12346 },
] };
const EDITION = { title: "Dune", authors: [{ key: "/authors/OL79034A" }], publish_date: "August 2, 2005", isbn_13: ["9780441013593"], isbn_10: ["0441013597"], works: [{ key: "/works/OL893415W" }], covers: [12345] };
const WORK = { title: "Dune", authors: [{ author: { key: "/authors/OL79034A" } }], first_publish_date: "1965", covers: [12345], description: { value: "A desert planet." } };
const AUTHOR = { name: "Frank Herbert" };

/** Open Library as a fake: search, edition by ISBN or id, work, author; logs every request. */
function openLibrary(log: string[]): typeof fetch {
  return async (input) => {
    const url = new URL(String(input));
    log.push(url.toString());
    const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { "content-type": "application/json" } });
    if (url.hostname !== "openlibrary.org") return new Response("not found", { status: 404 });
    if (url.pathname === "/search.json") return json(/dune/i.test(url.searchParams.get("q") ?? "") ? SEARCH : { numFound: 0, docs: [] });
    if (url.pathname === "/isbn/9780441013593.json" || url.pathname === "/books/OL7353617M.json") return json(EDITION);
    if (url.pathname === "/works/OL893415W.json") return json(WORK);
    if (url.pathname === "/authors/OL79034A.json") return json(AUTHOR);
    return new Response("not found", { status: 404 });
  };
}

const bodyOf = (c: { entity_input?: { body: string } }) => JSON.parse(c.entity_input!.body) as Record<string, unknown>;

describe("openlibrary", () => {
  it("reads ISBNs, links, and search hits", () => {
    expect(isbnOf("978-0-441-01359-3")).toBe("9780441013593");
    expect(isbnOf("isbn:044101359x")).toBe("044101359X");
    expect(isbnOf("Dune")).toBeNull();
    expect(pickIsbn(["0441013597", "9780441013593"])).toBe("9780441013593");
    expect(parseOpenLibraryUrl("https://openlibrary.org/works/OL893415W/Dune")).toEqual({ work: "OL893415W" });
    expect(parseOpenLibraryUrl("https://openlibrary.org/books/OL7353617M/Dune")).toEqual({ edition: "OL7353617M" });
    expect(parseOpenLibraryUrl("https://openlibrary.org/isbn/9780441013593")).toEqual({ isbn: "9780441013593" });
    expect(parseOpenLibraryUrl("https://example.com/works/OL1W")).toBeNull();
    expect(coverUrl(12345)).toBe("https://covers.openlibrary.org/b/id/12345-L.jpg");
    expect(sniffSubtype(LD_JSON, null, { url: "https://openlibrary.org/works/OL893415W" })).toBe("Book");
    const c = bookCandidate(fieldsFromSearchDoc(SEARCH.docs[0]!)!, 0.9);
    expect(c.aliases).toEqual(["olwork:OL893415W", "isbn:9780441013593", "https://openlibrary.org/works/OL893415W"]);
    expect(c.entity_input!.image).toBe("https://covers.openlibrary.org/b/id/12345-L.jpg");
    expect(describeEntity({ media_type: LD_JSON, subtype: "Book", body: c.entity_input!.body }).subtitle).toBe("Frank Herbert · 1965");
  });

  it("searches by name and ranks the exact title first", async () => {
    const log: string[] = [];
    const out = await resolveHint(env, null, { type: LD_JSON, subtype: "Book", hint: { text: "Dune" } }, { fetcher: openLibrary(log) });
    expect(out.map((c) => c.title)).toEqual(["Dune", "Dune Messiah"]);
    expect(out[0]).toMatchObject({ subtype: "Book", confidence: 0.9, subtitle: "Frank Herbert" });
    expect(out[1]!.confidence).toBe(0.6);
    expect(bodyOf(out[0]!)).toMatchObject({ "@type": "Book", name: "Dune", author: { "@type": "Person", name: "Frank Herbert" }, datePublished: "1965", isbn: "9780441013593", image: coverUrl(12345) });
    // Open Library answered, so Apple was never asked.
    expect(log.some((u) => u.includes("itunes.apple.com"))).toBe(false);
    expect(log[0]).toContain("fields=title,author_name,first_publish_year,isbn,key,cover_i");
  });

  it("looks up an edition by ISBN, with the author's name and the work's id", async () => {
    const log: string[] = [];
    const fetcher = openLibrary(log);
    const byUri = await resolveHint(env, null, { type: LD_JSON, hint: { uri: "isbn:9780441013593" } }, { fetcher });
    expect(byUri[0]).toMatchObject({ subtype: "Book", title: "Dune", subtitle: "Frank Herbert", confidence: 0.95 });
    expect(byUri[0]!.aliases).toEqual(["olwork:OL893415W", "isbn:9780441013593", "https://openlibrary.org/works/OL893415W"]);
    expect(bodyOf(byUri[0]!)).toMatchObject({ datePublished: "August 2, 2005", isbn: "9780441013593" });
    expect(log.filter((u) => u.endsWith("/isbn/9780441013593.json"))).toHaveLength(1);
    expect(log.filter((u) => u.endsWith("/authors/OL79034A.json"))).toHaveLength(1);
    // A bare ISBN typed as the name is the same lookup.
    const typed = await resolveHint(env, null, { type: LD_JSON, subtype: "Book", hint: { text: "978-0-441-01359-3" } }, { fetcher });
    expect(typed[0]).toMatchObject({ title: "Dune" });
  });

  it("looks up a work or an edition from an openlibrary.org link", async () => {
    const log: string[] = [];
    const fetcher = openLibrary(log);
    const work = await resolveHint(env, null, { type: LD_JSON, hint: { url: "https://openlibrary.org/works/OL893415W/Dune" } }, { fetcher });
    expect(work[0]).toMatchObject({ subtype: "Book", title: "Dune", subtitle: "Frank Herbert" });
    expect(bodyOf(work[0]!)).toMatchObject({ datePublished: "1965", description: "A desert planet." });
    expect(work[0]!.aliases).toContain("olwork:OL893415W");
    const edition = await resolveHint(env, null, { type: LD_JSON, hint: { url: "https://openlibrary.org/books/OL7353617M/Dune" } }, { fetcher });
    expect(edition[0]).toMatchObject({ title: "Dune" });
    expect(edition[0]!.aliases).toContain("isbn:9780441013593");
    // The page itself was never fetched for its HTML.
    expect(log.every((u) => u.endsWith(".json") || u.includes("/search.json"))).toBe(true);
  });

  it("answers a repeated query from the cache without a fetch", async () => {
    const log: string[] = [];
    const fetcher = openLibrary(log);
    await resolveHint(env, null, { type: LD_JSON, subtype: "Book", hint: { text: "Dune Messiah" } }, { fetcher });
    const searches = log.filter((u) => u.includes("/search.json"));
    expect(searches).toHaveLength(1);
    const again = await resolveHint(env, null, { type: LD_JSON, subtype: "Book", hint: { text: "Dune Messiah" } }, { fetcher });
    expect(again.map((c) => c.title)).toContain("Dune Messiah");
    expect(log.filter((u) => u.includes("/search.json"))).toHaveLength(1);
    const key = `cache/openlibrary/${[...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(searches[0]!)))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
    expect(await env.BYTES.get(key)).not.toBeNull();
  });
});
