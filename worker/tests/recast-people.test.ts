import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backfillRecastPeople, countUnrecorded } from "../src/entities/backfill-recast-people";
import { namedPeople, recordsFor } from "../src/entities/recast-people";
import { findByAlias, putEntity } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";
import { IMAGES } from "./fixtures/images";
import ropeDreamCast from "../../renderers/tests/fixtures/rope-dream-cast.json";

// Plan 60: the people a Recast names are shared Person records, found by id,
// with their pictures hashed once; a Recast's read hands the renderer the
// records by id. Wikimedia is answered here; nothing reaches the network.

const on = { ...env, PREVIEW_FETCH: "1" };
const jpeg = () => Uint8Array.from(atob(IMAGES.jpeg), (c) => c.charCodeAt(0));
const ROPE = JSON.stringify(ropeDreamCast);
const PEOPLE = namedPeople(ROPE);
/** Rope with every person's id and picture changed by a digit, so each test names people nobody has made a record for. */
const variant = (digit: number) => ROPE.replace(/wikidata:Q(\d+)/g, `wikidata:Q$1${digit}`).replace(/Special:FilePath\//g, `Special:FilePath/v${digit}_`);

/** Every Commons picture is a small JPEG; Wikidata and Wikipedia know nothing, so a save's fill adds nothing. Requests are logged. */
function world(log: string[]) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    log.push(url);
    if (url.startsWith("https://commons.wikimedia.org/wiki/Special:FilePath/")) return new Response(jpeg(), { headers: { "content-type": "image/jpeg" } });
    throw new TypeError(`fetch failed: ${url}`);
  });
}
const images = (log: string[]) => log.filter((u) => u.includes("Special:FilePath"));

let log: string[] = [];
beforeEach(() => {
  log = [];
  vi.stubGlobal("fetch", world(log));
});
afterEach(() => vi.unstubAllGlobals());

describe("a Recast's people as shared records", () => {
  it("reads every actor and director by id, once", () => {
    // Rope: 10 originals, 9 recasts (one role is kept), the director who is also the cameo.
    expect(PEOPLE.length).toBe(19);
    expect(PEOPLE.every((p) => /^(wikidata:Q\d+|imdb:nm\d+)$/.test(p.ref))).toBe(true);
    expect(new Set(PEOPLE.map((p) => p.ref)).size).toBe(PEOPLE.length);
    expect(namedPeople(JSON.stringify({ roles: [{ actor: { name: "Typed Name" } }, { originalActor: "A String" }] }))).toEqual([]);
  });

  it("saving a Recast makes a record for each person with an id and hashes the pictures; reading gives the ids and hashes", async () => {
    const who = await makePerson("recast");
    const saved = await call("POST", "/entities", { headers: who.headers, env: on, body: { media_type: LD_JSON, subtype: "DreamCast", body: ROPE } });
    expect(saved.status).toBe(201);
    const id = (saved.json as Json).id as string;

    // One shared record per id, in scope '', under the id as the body writes it.
    for (const p of PEOPLE) {
      const rows = await findByAlias(env, p.ref, [""]);
      expect(rows.filter((r) => r.subtype === "Person"), p.ref).toHaveLength(1);
    }
    expect(await countUnrecorded(env)).toBe(0);

    const read = await call("GET", `/entities/${id}/people`, { headers: who.headers, env: on });
    expect(read.status).toBe(200);
    const people = (read.json as { people: Record<string, { id: string; preview: { url: string; hash: string | null } | null }> }).people;
    for (const p of PEOPLE) {
      const rec = people[p.ref];
      expect(rec?.id, p.ref).toBeTruthy();
      if (p.image) {
        expect(rec!.preview?.hash, `${p.name} has a hash`).toBeTruthy();
        // The record's picture, sized by the source's rules, never the original file.
        expect(rec!.preview!.url).toMatch(/Special:FilePath\/.*[?&]width=\d+/);
      }
    }
    expect(Object.keys(people).length).toBeGreaterThanOrEqual(18);
    // The film itself is not stored here, so it has no record to give the poster.
    expect(people["imdb:tt0040746"]).toBeUndefined();
  });

  it("a second Recast naming the same people shares their records and fetches no picture again", async () => {
    const who = await makePerson("recast");
    const body = (name: string) => JSON.stringify({ ...JSON.parse(variant(1)), name });
    await call("POST", "/entities", { headers: who.headers, env: on, body: { media_type: LD_JSON, subtype: "DreamCast", body: body("Rope again") } });
    const first = images(log).length;
    expect(first).toBeGreaterThan(0);
    const before = await env.DB.prepare("SELECT count(*) AS n FROM entity WHERE subtype = 'Person' AND scope = ''").first<{ n: number }>();
    const other = await makePerson("recast");
    await call("POST", "/entities", { headers: other.headers, env: on, body: { media_type: LD_JSON, subtype: "DreamCast", body: body("Rope, my way") } });
    const after = await env.DB.prepare("SELECT count(*) AS n FROM entity WHERE subtype = 'Person' AND scope = ''").first<{ n: number }>();
    expect(after!.n).toBe(before!.n);
    expect(images(log).length).toBe(first);
  });

  it("a person typed by name with no id stays in the body and gets no record; a thing that is not a Recast has no people", async () => {
    const who = await makePerson("recast");
    const body = JSON.stringify({ "@context": "https://types.artifact.com/context.jsonld", "@type": "DreamCast", name: "Small", about: { "@type": "Movie", name: "Small" }, roles: [{ "@type": "Recast", characterName: "X", originalActor: { "@type": "Person", name: "Nobody Known" } }] });
    const saved = await call("POST", "/entities", { headers: who.headers, env: on, body: { media_type: LD_JSON, subtype: "DreamCast", body } });
    const id = (saved.json as Json).id as string;
    expect(((await call("GET", `/entities/${id}/people`, { headers: who.headers, env: on })).json as { people: object }).people).toEqual({});
    const note = await call("POST", "/entities", { headers: who.headers, env: on, body: { media_type: "text/plain", body: "just a note" } });
    expect(((await call("GET", `/entities/${(note.json as Json).id}/people`, { headers: who.headers, env: on })).json as { people: object }).people).toEqual({});
  });

  it("an id with no record is absent, and a record found under either of its ids is the one", async () => {
    const put = await putEntity(env, { mediaType: LD_JSON, subtype: "Person", bytes: new TextEncoder().encode(JSON.stringify({ "@type": "Person", name: "Ada Test", sameAs: ["wikidata:Q9990001", "imdb:nm9990001"] })), aliases: ["wikidata:Q9990001", "imdb:nm9990001"], ownerId: "someone" });
    const got = await recordsFor(env, ["wikidata:Q9990001", "imdb:nm9990001", "wikidata:Q9990002"]);
    expect(Object.keys(got).sort()).toEqual(["imdb:nm9990001", "wikidata:Q9990001"]);
    expect(got["wikidata:Q9990001"]!.id).toBe(put.entity.id);
  });
});

describe("the Recast people backfill", () => {
  it("counts the ids with no record, makes them in small batches, and a second run fetches nothing", async () => {
    // Stored before the save made records: put straight into the store.
    const old = await putEntity(env, { mediaType: LD_JSON, subtype: "DreamCast", bytes: new TextEncoder().encode(JSON.stringify({ ...JSON.parse(variant(2)), name: "Rope, stored before" })), ownerId: "someone", fetcher: world([]) as unknown as typeof fetch });
    const before = await countUnrecorded(env);
    expect(before).toBeGreaterThanOrEqual(18);

    // Dry: reads only.
    const dry = await backfillRecastPeople(on, { dry: true });
    expect(dry.behind).toContain(old.entity.id);
    expect(dry.unrecorded).toBe(before);
    expect(images(log)).toEqual([]);
    expect(await countUnrecorded(env)).toBe(before);

    // Live, one Recast at a time, to the end.
    let cursor: string | null = null;
    let last;
    let calls = 0;
    do {
      last = await backfillRecastPeople(on, { limit: 1, cursor });
      cursor = last.cursor;
      calls++;
    } while (cursor && calls < 200);
    expect(last.unrecorded).toBe(0);
    expect(await countUnrecorded(env)).toBe(0);
    const stored = namedPeople(variant(2));
    const made = await recordsFor(env, stored.map((p) => p.ref));
    for (const p of stored) if (p.image) expect(made[p.ref]!.preview?.hash, p.name).toBeTruthy();

    const seen = images(log).length;
    let again: string | null = null;
    do {
      const r = await backfillRecastPeople(on, { limit: 5, cursor: again });
      expect(r.processed).toBe(0);
      again = r.cursor;
    } while (again);
    expect(images(log).length).toBe(seen);
  });

  it("is an operator route: 404 without the token", async () => {
    const { adminApp } = await import("../src/admin/routes");
    const app = adminApp();
    expect((await app.request("http://localhost/admin/backfill/recast-people", { method: "POST" }, on)).status).toBe(404);
    const token = "t".repeat(40);
    const res = await app.request("http://localhost/admin/backfill/recast-people?dry=1", { method: "POST", headers: { authorization: `Bearer ${token}` } }, { ...on, ADMIN_TOKEN: token });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ unrecorded: expect.any(Number), cursor: null });
  });
});
