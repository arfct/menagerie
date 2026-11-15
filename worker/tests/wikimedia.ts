// Wikidata's and Wikipedia's APIs over the Rope fixtures, for tests that
// read credits or people; nothing reaches the network.
import ropeCast from "./fixtures/cast/rope.wikitext?raw";
import ropeFilm from "./fixtures/cast/rope-film.json";
import ropePeople from "./fixtures/cast/rope-people.json";

type Entities = Record<string, Record<string, unknown>>;
export const ITEMS: Entities = { ...(ropeFilm as { entities: Entities }).entities, ...(ropePeople as { entities: Entities }).entities };
/** Which catalog classes each item reaches by P31/P279*, as the query service answers. */
const CLASSES: Record<string, string[]> = { Q109564: ["Q11424"], ...Object.fromEntries(Object.keys((ropePeople as { entities: Entities }).entities).map((q) => [q, ["Q5"]])) };

/** Wikidata's and Wikipedia's APIs over the fixtures; anything else refused. Logs each URL and its User-Agent. */
export function wikimedia(log: { url: string; ua: string | null }[] = []): typeof fetch {
  return async (input, init) => {
    const url = new URL(String(input));
    log.push({ url: url.toString(), ua: new Headers(init?.headers).get("user-agent") });
    const p = url.searchParams;
    if (url.hostname === "www.wikidata.org" && p.get("action") === "wbgetentities" && p.get("ids")) {
      return Response.json({ entities: Object.fromEntries(p.get("ids")!.split("|").map((id) => [id, ITEMS[id] ?? { id, missing: "" }])) });
    }
    if (url.hostname === "www.wikidata.org" && p.get("action") === "wbgetentities" && p.get("sites") === "enwiki") {
      const titles = p.get("titles")!.split("|");
      const found = Object.values(ITEMS).filter((e) => titles.includes((e.sitelinks as Record<string, { title: string }> | undefined)?.enwiki?.title ?? ""));
      return Response.json({ entities: Object.fromEntries(found.length ? found.map((e) => [e.id, e]) : [["-1", { missing: "" }]]) });
    }
    if (url.hostname === "www.wikidata.org" && p.get("list") === "search") {
      return Response.json({ query: { search: p.get("srsearch") === "haswbstatement:P345=tt0040746" ? [{ title: "Q109564" }] : [] } });
    }
    if (url.hostname === "www.wikidata.org" && p.get("action") === "wbsearchentities") {
      return Response.json({ search: [{ id: "Q109564", label: "Rope", description: "1948 film by Alfred Hitchcock" }, { id: "Q102462", label: "James Stewart", description: "American actor (1908–1997)" }] });
    }
    if (url.hostname === "query.wikidata.org") {
      const query = new URLSearchParams(String(init?.body)).get("query") ?? "";
      const items = [...query.matchAll(/wd:(Q\d+)/g)].map((m) => m[1]!);
      const bindings = items.flatMap((i) => (CLASSES[i] ?? []).filter((c) => query.includes(`wd:${c} `) || query.includes(`wd:${c} }`)).map((c) => ({ item: { value: `http://www.wikidata.org/entity/${i}` }, class: { value: `http://www.wikidata.org/entity/${c}` } })));
      return Response.json({ results: { bindings } });
    }
    if (url.hostname === "en.wikipedia.org" && p.get("page") === "Rope (film)") {
      if (p.get("prop") === "sections") return Response.json({ parse: { sections: [{ line: "Plot", index: "1" }, { line: "Cast", index: "2" }, { line: "Production", index: "3" }] } });
      if (p.get("prop") === "wikitext" && p.get("section") === "2") return Response.json({ parse: { wikitext: { "*": ropeCast } } });
    }
    throw new TypeError(`fetch failed: ${url}`);
  };
}

