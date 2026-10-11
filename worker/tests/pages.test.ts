import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyCanonicalPage, pageOf } from "../src/entities/page";
import { getEntity } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// A web page as a thing (plans/42): stored as a JSON-LD WebPage, it shows as
// a rich link to its own URL, and the row learns from the page's snapshot
// whether the page may be framed.

const PAGE = `<!doctype html><html lang="en"><head><title>Why marbles roll</title><meta property="og:site_name" content="Glass Weekly"><meta property="og:description" content="A short history."><meta property="og:image" content="https://glass.example/i.jpg"></head><body></body></html>`;

function serving(pages: Record<string, Response | (() => Response)>): typeof fetch {
  return async (input) => {
    const page = pages[String(input)];
    if (!page) return new Response("not found", { status: 404, headers: { "content-type": "text/html" } });
    return typeof page === "function" ? page() : page.clone();
  };
}

describe("a page as a thing", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("stores from a pasted link as a WebPage, with the page's site as its page and the frame answer from its headers", async () => {
    const a = await makePerson("reader");
    const fetcher = serving({ "https://glass.example/why": new Response(PAGE, { headers: { "content-type": "text/html", "x-frame-options": "DENY" } }) });
    vi.stubGlobal("fetch", fetcher);
    const c = (await call("POST", "/collections", { headers: a.headers, body: { title: "Reading" } })).json as { id: string };
    const resolved = await call("POST", "/entities/resolve", { headers: a.headers, body: { type: LD_JSON, hint: { url: "https://glass.example/why" } } });
    const candidate = (resolved.json.candidates as Json[])[0]!;
    expect(candidate).toMatchObject({ subtype: "WebPage", title: "Why marbles roll" });
    expect(candidate.page).toMatchObject({ url: "https://glass.example/why", domain: "glass.example", site_name: "Glass Weekly", embeddable: false });
    // A link resolves under the auto-add line, so the client adds the candidate by what it would store, as the Add flow does.
    const added = await call("POST", `/collections/${c.id}/items`, { headers: a.headers, body: { items: [{ entity: candidate.entity_input }] } });
    expect(added.status).toBe(200);
    expect((added.json.results as Json[])[0]!.status).toBe("added");
    const item = (added.json.added as Json[])[0]!;
    const entity = item.entity as Json;
    expect(entity).toMatchObject({ media_type: LD_JSON, subtype: "WebPage", title: "Why marbles roll" });
    expect(entity.page).toMatchObject({ url: "https://glass.example/why", domain: "glass.example", site_name: "Glass Weekly", embeddable: false });
    const row = (await getEntity(env, entity.id as string))!;
    expect(row).toMatchObject({ page_url: "https://glass.example/why", page_site: "Glass Weekly", page_frame: 0 });
    // The picture named in the bytes is the thing's own.
    expect(row.preview_src).toBe("https://glass.example/i.jpg");
  });

  it("derives the page from the bytes before the row has learned it, and keeps the frame answer once it has", async () => {
    const a = await makePerson("agent");
    const body = JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", url: "https://open.example/post", name: "A post", publisher: { "@type": "Organization", name: "Open" } });
    const fetcher = serving({ "https://open.example/post": new Response("<html><head><title>A post</title></head></html>", { headers: { "content-type": "text/html" } }) });
    vi.stubGlobal("fetch", fetcher);
    const created = await call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "WebPage", body, title: "A post" } });
    expect(created.status).toBe(201);
    const id = created.json.id as string;
    const row = (await getEntity(env, id))!;
    expect(pageOf({ ...row, page_url: null, page_site: null, page_frame: null })).toMatchObject({ url: "https://open.example/post", site_name: "Open", embeddable: null });
    expect(row.page_frame).toBe(1);
    // Read once: a later pass with a site that now refuses changes nothing.
    vi.stubGlobal("fetch", serving({ "https://open.example/post": new Response("<html></html>", { headers: { "content-type": "text/html", "x-frame-options": "DENY" } }) }));
    await applyCanonicalPage(env, row);
    expect((await getEntity(env, id))!.page_frame).toBe(1);
    const read = await call("GET", `/entities/${id}`, { headers: a.headers });
    expect(read.json.page).toEqual({ url: "https://open.example/post", domain: "open.example", site_name: "Open", rating: null, rating_count: null, embeddable: true, read_at: expect.any(String) });
  });

  it("gives a thing with no page a null page, and a place its Maps page without a frame answer", async () => {
    const note = { media_type: "text/markdown", subtype: null, body: "hi", page_url: null, page_site: null, page_rating: null, page_rating_count: null, page_fetched_at: null, page_frame: null };
    expect(pageOf(note)).toBeNull();
    const place = { ...note, media_type: LD_JSON, subtype: "Place", body: JSON.stringify({ "@type": "Place", name: "X", sameAs: "https://maps.google.com/?cid=123" }) };
    expect(pageOf(place)).toMatchObject({ url: "https://maps.google.com/?cid=123", site_name: "Google Maps", embeddable: null });
  });
});
