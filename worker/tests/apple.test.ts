import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { appleCandidate, artwork, parseAppleUrl, typeOfResult, type AppleResult } from "../src/resolvers/apple";
import { resolveHint, sniffSubtype } from "../src/resolvers";
import { LD_JSON } from "../src/entities/types";
import { describe as describeEntity } from "@menagerie/spec/catalog";

// Books, films, music, and apps through Apple's Search API (plans/42, 2):
// a name searches, an id or a store link looks up, and a repeated query
// comes from the day's cache without a fetch.

const DUNE: AppleResult = { kind: "ebook", trackId: 364709193, trackName: "Dune", artistName: "Frank Herbert", artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/Publication/dune.jpg/100x100bb.jpg", releaseDate: "2010-06-01T07:00:00Z", trackViewUrl: "https://books.apple.com/us/book/dune/id364709193?uo=4", description: "<p>Set on the desert planet Arrakis.</p>", primaryGenreName: "Sci-Fi & Fantasy" };
const ARRIVAL: AppleResult = { wrapperType: "track", kind: "feature-movie", trackId: 1175275700, trackName: "Arrival", artistName: "Denis Villeneuve", artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/Video/arrival.jpg/100x100bb.jpg", releaseDate: "2016-11-11T08:00:00Z", trackViewUrl: "https://itunes.apple.com/us/movie/arrival/id1175275700?uo=4", longDescription: "A linguist is recruited.", primaryGenreName: "Sci-Fi & Fantasy", contentAdvisoryRating: "PG-13" };
const ABBEY: AppleResult = { wrapperType: "collection", collectionType: "Album", collectionId: 1441164426, collectionName: "Abbey Road", artistName: "The Beatles", artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/Music/abbey.jpg/100x100bb.jpg", releaseDate: "1969-09-26T07:00:00Z", collectionViewUrl: "https://music.apple.com/us/album/abbey-road/1441164426?uo=4", trackCount: 17, primaryGenreName: "Rock" };
const SOMETHING: AppleResult = { wrapperType: "track", kind: "song", trackId: 1441164738, trackName: "Something", artistName: "The Beatles", collectionId: 1441164426, collectionName: "Abbey Road", artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/Music/abbey.jpg/100x100bb.jpg", releaseDate: "1969-09-26T07:00:00Z", trackViewUrl: "https://music.apple.com/us/album/something/1441164426?i=1441164738&uo=4", collectionViewUrl: "https://music.apple.com/us/album/abbey-road/1441164426?uo=4", trackTimeMillis: 182000 };
const NUMBERS: AppleResult = { wrapperType: "software", kind: "software", trackId: 361304891, trackName: "Numbers", artistName: "Apple", sellerName: "Apple Inc.", bundleId: "com.apple.Numbers", artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/Purple/numbers.png/100x100bb.jpg", releaseDate: "2010-04-01T07:00:00Z", trackViewUrl: "https://apps.apple.com/us/app/numbers/id361304891?uo=4", primaryGenreName: "Productivity", minimumOsVersion: "16.0", version: "14.2", price: 0, currency: "USD", description: "Spreadsheets." };

const ALL = [DUNE, ARRIVAL, ABBEY, SOMETHING, NUMBERS];

/** Apple as a fake: search by media word, lookup by id, isbn, or bundle id; logs every request. */
function apple(log: string[]): typeof fetch {
  return async (input) => {
    const url = new URL(String(input));
    log.push(url.toString());
    if (url.hostname !== "itunes.apple.com") return new Response("not found", { status: 404 });
    const ok = (results: AppleResult[]) => new Response(JSON.stringify({ resultCount: results.length, results }), { headers: { "content-type": "application/json" } });
    if (url.pathname === "/lookup") {
      const id = url.searchParams.get("id");
      if (id) return ok(ALL.filter((r) => String(r.trackId ?? r.collectionId) === id));
      if (url.searchParams.get("isbn") === "9780441013593") return ok([DUNE]);
      if (url.searchParams.get("bundleId") === "com.apple.Numbers") return ok([NUMBERS]);
      return ok([]);
    }
    const term = (url.searchParams.get("term") ?? "").toLowerCase();
    const media = url.searchParams.get("media");
    const byMedia: Record<string, AppleResult[]> = { ebook: [DUNE], all: [SOMETHING, ARRIVAL], music: url.searchParams.get("entity") === "song" ? [SOMETHING] : [ABBEY], software: [NUMBERS] };
    // A mixed search answers with every kind, as Apple's does; the resolver keeps the kind asked for.
    if (media === "all") return ok(byMedia.all!);
    return ok((byMedia[media ?? ""] ?? []).filter((r) => (r.trackName ?? r.collectionName ?? "").toLowerCase().includes(term)));
  };
}

const bodyOf = (c: { entity_input?: { body: string } }) => JSON.parse(c.entity_input!.body) as Record<string, unknown>;

describe("apple", () => {
  it("reads Apple's kinds, rewrites artwork to 600, and parses store links", () => {
    expect(ALL.map(typeOfResult)).toEqual(["Book", "Movie", "MusicAlbum", "MusicRecording", "SoftwareApplication"]);
    expect(artwork(DUNE.artworkUrl100)).toBe("https://is1-ssl.mzstatic.com/image/thumb/Publication/dune.jpg/600x600bb.jpg");
    expect(parseAppleUrl("https://apps.apple.com/us/app/numbers/id361304891")).toEqual({ type: "SoftwareApplication", id: "361304891" });
    expect(parseAppleUrl("https://books.apple.com/us/book/dune/id364709193")).toEqual({ type: "Book", id: "364709193" });
    expect(parseAppleUrl("https://music.apple.com/us/album/abbey-road/1441164426")).toEqual({ type: "MusicAlbum", id: "1441164426" });
    expect(parseAppleUrl("https://music.apple.com/us/album/something/1441164426?i=1441164738")).toEqual({ type: "MusicRecording", id: "1441164738" });
    expect(parseAppleUrl("https://tv.apple.com/us/movie/arrival/umc.cmc.abc123")).toEqual({ type: "Movie", term: "arrival" });
    expect(parseAppleUrl("https://example.com/app/id1")).toBeNull();
    expect(sniffSubtype(LD_JSON, null, { url: "https://apps.apple.com/us/app/numbers/id361304891" })).toBe("SoftwareApplication");
    expect(sniffSubtype(LD_JSON, null, { url: "https://music.apple.com/us/album/abbey-road/1441164426" })).toBe("MusicAlbum");
    expect(sniffSubtype(LD_JSON, null, { uri: "apple:364709193" })).toBe("CreativeWork");
  });

  it("builds catalog JSON-LD with the fields the card reads, and no director for a film", () => {
    const film = appleCandidate(ARRIVAL)!;
    expect(film.subtype).toBe("Movie");
    expect(bodyOf(film)).not.toHaveProperty("director");
    expect(describeEntity({ media_type: LD_JSON, subtype: "Movie", body: film.entity_input!.body }).subtitle).toBe("2016");
    const track = appleCandidate(SOMETHING)!;
    expect(describeEntity({ media_type: LD_JSON, subtype: "MusicRecording", body: track.entity_input!.body }).subtitle).toBe("The Beatles · Abbey Road");
    expect(bodyOf(track).duration).toBe("PT3M2S");
    const album = appleCandidate(ABBEY)!;
    expect(album.aliases).toEqual(["apple:1441164426", "https://music.apple.com/us/album/abbey-road/1441164426?uo=4"]);
    expect(describeEntity({ media_type: LD_JSON, subtype: "MusicAlbum", body: album.entity_input!.body }).subtitle).toBe("The Beatles · 1969");
    const app = appleCandidate(NUMBERS)!;
    expect(app.aliases).toContain("bundle:com.apple.Numbers");
    expect(describeEntity({ media_type: LD_JSON, subtype: "SoftwareApplication", body: app.entity_input!.body }).subtitle).toBe("Productivity · iOS");
    expect(app.entity_input!.image).toBe("https://is1-ssl.mzstatic.com/image/thumb/Purple/numbers.png/600x600bb.jpg");
  });

  it("searches by name for the type asked for, and only that type", async () => {
    const log: string[] = [];
    const fetcher = apple(log);
    const books = await resolveHint(env, null, { type: LD_JSON, subtype: "Book", hint: { text: "Dune" } }, { fetcher });
    expect(books.map((c) => c.subtype)).toEqual(["Book"]);
    expect(books[0]).toMatchObject({ title: "Dune", subtitle: "Frank Herbert", confidence: 0.9 });
    expect(bodyOf(books[0]!)).toMatchObject({ "@type": "Book", author: { name: "Frank Herbert" }, datePublished: "2010-06-01", description: "Set on the desert planet Arrakis." });
    // Open Library is asked first for a book and found nothing; Apple's search named the media.
    expect(log.some((u) => u.startsWith("https://openlibrary.org/search.json"))).toBe(true);
    expect(log.find((u) => u.includes("itunes.apple.com/search"))).toContain("media=ebook&entity=ebook");
    const films = await resolveHint(env, null, { type: LD_JSON, subtype: "Movie", hint: { text: "Arrival" } }, { fetcher });
    expect(films.map((c) => c.subtype)).toEqual(["Movie"]);
    expect(log.find((u) => u.includes("itunes.apple.com/search?term=Arrival"))).toContain("media=all&limit=50");
    const apps = await resolveHint(env, null, { type: LD_JSON, subtype: "MobileApplication", hint: { text: "Numbers" } }, { fetcher });
    expect(apps.map((c) => c.subtype)).toEqual(["SoftwareApplication"]);
    const songs = await resolveHint(env, null, { type: LD_JSON, subtype: "MusicRecording", hint: { text: "Something" } }, { fetcher });
    expect(songs[0]).toMatchObject({ subtype: "MusicRecording", title: "Something" });
    expect(await resolveHint(env, null, { type: "text/plain", hint: { text: "Dune" } }, { fetcher })).toEqual([]);
  });

  it("looks up by apple:, isbn:, and bundle: ids and by a store link", async () => {
    const log: string[] = [];
    const fetcher = apple(log);
    const byId = await resolveHint(env, null, { type: LD_JSON, hint: { uri: "apple:1175275700" } }, { fetcher });
    expect(byId[0]).toMatchObject({ subtype: "Movie", title: "Arrival", confidence: 0.95 });
    const byIsbn = await resolveHint(env, null, { type: LD_JSON, hint: { uri: "isbn:9780441013593" } }, { fetcher });
    expect(byIsbn[0]).toMatchObject({ subtype: "Book", title: "Dune" });
    expect(byIsbn[0]!.aliases).toEqual(["apple:364709193", "isbn:9780441013593", DUNE.trackViewUrl]);
    expect(bodyOf(byIsbn[0]!).isbn).toBe("9780441013593");
    const byBundle = await resolveHint(env, null, { type: LD_JSON, hint: { uri: "bundle:com.apple.Numbers" } }, { fetcher });
    expect(byBundle[0]).toMatchObject({ subtype: "SoftwareApplication", title: "Numbers" });
    const byLink = await resolveHint(env, null, { type: LD_JSON, hint: { url: "https://music.apple.com/us/album/something/1441164426?i=1441164738" } }, { fetcher });
    expect(byLink[0]).toMatchObject({ subtype: "MusicRecording", title: "Something" });
    expect(log.filter((u) => u.includes("/lookup?id=1441164738"))).toHaveLength(1);
    const tv = await resolveHint(env, null, { type: LD_JSON, hint: { url: "https://tv.apple.com/us/movie/arrival/umc.cmc.abc" } }, { fetcher });
    expect(tv[0]).toMatchObject({ subtype: "Movie", title: "Arrival" });
    // Nothing outside Apple was fetched for a store link.
    expect(log.every((u) => u.startsWith("https://itunes.apple.com/") || u.startsWith("https://openlibrary.org/"))).toBe(true);
  });

  it("answers a repeated query from the cache without a fetch", async () => {
    const log: string[] = [];
    const fetcher = apple(log);
    const first = await resolveHint(env, null, { type: LD_JSON, subtype: "MusicAlbum", hint: { text: "Abbey Road" } }, { fetcher });
    expect(first[0]).toMatchObject({ title: "Abbey Road" });
    const fetched = log.filter((u) => u.includes("itunes.apple.com/search"));
    expect(fetched).toHaveLength(1);
    const again = await resolveHint(env, null, { type: LD_JSON, subtype: "MusicAlbum", hint: { text: "Abbey Road" } }, { fetcher });
    expect(again[0]).toMatchObject({ title: "Abbey Road" });
    expect(log.filter((u) => u.includes("itunes.apple.com/search"))).toHaveLength(1);
    const key = `cache/apple/${[...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fetched[0]!)))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
    expect(await env.BYTES.get(key)).not.toBeNull();
  });
});
