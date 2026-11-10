import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { entries, validate } from "@menagerie/spec/catalog";
import registry from "@menagerie/renderers/renderers.json";
import { makers } from "@menagerie/renderers/registry";
import { api } from "../src/api";
import { putEntity } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";
import { answerFrom, answerLookup, loadFrom, makeFromPath, makesFrom } from "../app/lib/madeFrom";
import { makePerson } from "./helpers";
import ropeCast from "./fixtures/cast/rope.wikitext?raw";
import ropeFilm from "./fixtures/cast/rope-film.json";
import ropePeople from "./fixtures/cast/rope-people.json";

// Plan 58, step 4's exit test: a type declared only in the catalog and the
// renderer registry, made from Movie with its credits, appears on a film
// and its editor receives the film and the film's credits. No Worker or app
// code names the type.

const FIXTURE = "CastSheetFixture";
const KEY = `${LD_JSON};${FIXTURE}`;
const ENTRY = { parent: "CreativeWork", label: "Cast sheet", plural: "Cast sheets", from: { classes: ["Movie"], with: ["credits"] } };

type Entities = Record<string, Record<string, unknown>>;
const ITEMS: Entities = { ...(ropeFilm as { entities: Entities }).entities, ...(ropePeople as { entities: Entities }).entities };

/** The app's fetches go to the API as the signed-in person; Wikimedia's come from the fixtures. */
function world(headers: Record<string, string>): typeof fetch {
  return async (input, init) => {
    const url = String(input);
    if (url.startsWith("/api/")) {
      const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
      return api.request(`http://localhost${url}`, { ...init, headers: { ...((init?.headers as Record<string, string> | undefined) ?? {}), ...headers } }, env, ctx);
    }
    const u = new URL(url);
    const p = u.searchParams;
    if (u.hostname === "www.wikidata.org" && p.get("ids")) return Response.json({ entities: Object.fromEntries(p.get("ids")!.split("|").map((id) => [id, ITEMS[id] ?? { id, missing: "" }])) });
    if (u.hostname === "www.wikidata.org" && p.get("list") === "search") return Response.json({ query: { search: [{ title: "Q109564" }] } });
    if (u.hostname === "www.wikidata.org" && p.get("action") === "wbsearchentities") return Response.json({ search: [{ id: "Q102462", label: "James Stewart" }] });
    if (u.hostname === "query.wikidata.org") {
      const q = `${p.get("query") ?? ""}${typeof init?.body === "string" ? decodeURIComponent(init.body) : ""}`;
      if (q.includes("Q109564")) return Response.json({ results: { bindings: [{ item: { value: "http://www.wikidata.org/entity/Q109564" }, class: { value: "http://www.wikidata.org/entity/Q11424" } }] } });
      return Response.json({ results: { bindings: [{ item: { value: "http://www.wikidata.org/entity/Q102462" }, class: { value: "http://www.wikidata.org/entity/Q5" } }] } });
    }
    if (u.hostname === "en.wikipedia.org" && p.get("prop") === "sections") return Response.json({ parse: { sections: [{ line: "Cast", index: "2" }] } });
    if (u.hostname === "en.wikipedia.org" && p.get("prop") === "wikitext") return Response.json({ parse: { wikitext: { "*": ropeCast } } });
    throw new TypeError(`fetch failed: ${url}`);
  };
}

const reg = registry as { renderers: Record<string, unknown> };

afterEach(() => {
  delete (entries as Record<string, unknown>)[FIXTURE];
  delete reg.renderers[KEY];
  vi.unstubAllGlobals();
});

describe("types made from things (plans/58, decision 5)", () => {
  it("offers a fixture type on a film and hands its editor the film and its credits", async () => {
    const film = { media_type: LD_JSON, subtype: "Movie" };
    // Dream Cast (plans/59) is the catalog's own made-from type; the fixture is counted beside it.
    const others = (e: Parameters<typeof makesFrom>[0]) => makesFrom(e).filter((o) => o.type !== "DreamCast");
    expect(makesFrom(film).map((o) => o.type)).toEqual(["DreamCast"]);
    expect(others(film)).toEqual([]);
    (entries as Record<string, unknown>)[FIXTURE] = ENTRY;
    // Declared in the catalog only: no renderer that edits, no offer.
    expect(validate()).toEqual([]);
    expect(others(film)).toEqual([]);
    reg.renderers[KEY] = { script: "/r/cast-sheet-fixture.js", modes: ["one", "edit"], label: "Cast sheet" };
    expect(makers(reg as Parameters<typeof makers>[0]).some((m) => m.key === KEY)).toBe(true);
    const [offer] = others(film);
    expect(offer).toEqual({ type: FIXTURE, label: "New Cast sheet", with: ["credits"], make: KEY });
    expect(makesFrom({ media_type: LD_JSON, subtype: "Book" })).toEqual([]);

    const a = await makePerson("maker");
    const stored = await putEntity(env, { mediaType: LD_JSON, subtype: "Movie", bytes: new TextEncoder().encode(JSON.stringify({ "@context": "https://schema.org", "@type": "Movie", name: "Rope", identifier: "made-from" })), title: "Rope", aliases: ["imdb:tt0040746"], ownerId: a.id });
    expect(makeFromPath(offer!, stored.entity.id)).toBe(`/add?make=${encodeURIComponent(KEY)}&from=${stored.entity.id}`);
    const fetcher = world(a.headers);
    vi.stubGlobal("fetch", fetcher);
    const from = await loadFrom(stored.entity.id, offer!.with, fetcher);
    expect(from?.entity).toMatchObject({ id: stored.entity.id, subtype: "Movie", title: "Rope" });
    expect(JSON.parse(from!.entity.body!)).toMatchObject({ name: "Rope" });
    expect(from!.credits!.filter((c) => c.role === "actor").map((c) => c.characterName ?? "")).toEqual(["Rupert Cadell", "Brandon Shaw", "Phillip Morgan", "Mr. Henry Kentley", "Mrs. Anita Atwater", "Kenneth Lawrence", "Mrs. Wilson", "David Kentley", "Janet Walker", ""]);
    // Without `credits` in `with`, none are read.
    expect((await loadFrom(stored.entity.id, [], fetcher))?.credits).toBeUndefined();
    // An editor's lookup is answered from GET /lookup.
    expect(await answerLookup({ class: "Person", q: "James Stewart" }, fetcher)).toMatchObject({ q: "James Stewart", class: "Person", results: [{ name: "James Stewart", sameAs: "wikidata:Q102462" }] });
    // An editor that found the film by name (plans/59): the stored film, found by its id, with its credits.
    const chosen = await answerFrom({ class: "Movie", sameAs: "wikidata:Q109564" }, "DreamCast", fetcher);
    expect(chosen?.entity.id).toBe(stored.entity.id);
    expect(chosen!.credits!.filter((c) => c.role === "actor")).toHaveLength(10);
    // Only a class the made type is made from, and only a Wikidata id.
    expect(await answerFrom({ class: "Book", sameAs: "wikidata:Q109564" }, "DreamCast", fetcher)).toBeNull();
    expect(await answerFrom({ class: "Movie", sameAs: "imdb:tt0040746" }, "DreamCast", fetcher)).toBeNull();
    expect(await answerFrom({ class: "Movie", sameAs: "wikidata:Q109564" }, "Recipe", fetcher)).toBeNull();
  });
});
