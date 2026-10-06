import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { fetchPreview } from "../src/entities/preview";
import { putEntity } from "../src/entities/store";
import { BOT_UA, cachedSnapshot, fetchSnapshot, mergeSnapshots, pageAliases, siteOf, snapshotFromHtml, snapshotFromPage } from "../src/pages/snapshot";
import { resolveHint } from "../src/resolvers";
import { agentsApp } from "../src/agents/routes";
import { makePerson } from "./helpers";

// Plans/10, Fetching a URL: one snapshot per page, metadata only, cached
// for everyone; the page a client already has fills a bot wall and is
// never cached; every resolver reads the snapshot; links arrive titled and
// imaged; any known JSON-LD type arrives as itself.

const LD = "application/ld+json";
const ARTICLE = `<!doctype html><html lang="en"><head><title>Why marbles roll | Glass Weekly</title>
<meta property="og:title" content="Why marbles roll"><meta property="og:description" content="A short history of glass toys.">
<meta property="og:site_name" content="Glass Weekly"><meta property="og:image" content="/img/marbles.jpg"><meta name="twitter:image" content="https://cdn.glass.example/tw.jpg">
<meta property="article:author" content="R. Glass"><link rel="canonical" href="https://www.glass.example/why-marbles-roll"><link rel="icon" href="/fav.png">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","name":"Why marbles roll"}</script></head><body>Lots of text that is never kept.</body></html>`;
const MOVIE = `<html><head><title>Heat (1995)</title><meta property="og:image" content="https://img.films.example/heat.jpg">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebSite","name":"Films"},{"@type":"Movie","name":"Heat","director":{"@type":"Person","name":"Michael Mann"},"datePublished":"1995-12-15","image":"https://img.films.example/heat-poster.jpg","review":[{"x":1}],"aggregateRating":{"ratingValue":9}}]}</script></head></html>`;

function site(pages: Record<string, string | { status: number; headers?: Record<string, string>; body?: string }>, log: string[] = []): typeof fetch {
  return async (input, init) => {
    const url = String(input);
    log.push(`${url} ${new Headers(init?.headers).get("user-agent") ?? ""}`);
    const page = pages[url];
    if (page === undefined) return new Response("not found", { status: 404, headers: { "content-type": "text/html" } });
    if (typeof page === "string") return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
    return new Response(page.body ?? "", { status: page.status, headers: page.headers ?? { "content-type": "text/html" } });
  };
}

describe("the page snapshot", () => {
  it("keeps the metadata and none of the text, with images ranked and absolute and a same-site canonical", () => {
    const s = snapshotFromHtml(ARTICLE, "https://glass.example/why-marbles-roll?utm_source=feed", "https://glass.example/why-marbles-roll?utm_source=feed");
    expect(s.title).toBe("Why marbles roll");
    expect(s.description).toBe("A short history of glass toys.");
    expect(s.site_name).toBe("Glass Weekly");
    expect(s.lang).toBe("en");
    expect(s.canonical_url).toBe("https://www.glass.example/why-marbles-roll");
    expect(s.images).toEqual(["https://glass.example/img/marbles.jpg", "https://cdn.glass.example/tw.jpg"]);
    expect(s.meta["article:author"]).toBe("R. Glass");
    expect(s.favicon).toBe("https://glass.example/fav.png");
    expect(JSON.stringify(s)).not.toContain("never kept");
    expect(pageAliases(s)).toEqual(["https://www.glass.example/why-marbles-roll", "https://glass.example/why-marbles-roll"]);
  });

  it("refuses a canonical that names another site", () => {
    const s = snapshotFromHtml(`<html><head><title>x</title><link rel="canonical" href="https://evil.example/page"></head></html>`, "https://good.example/a");
    expect(s.canonical_url).toBe("https://good.example/a");
    expect(siteOf("shop.example.co.uk")).toBe("example.co.uk");
    expect(siteOf("www.example.com")).toBe("example.com");
  });

  it("fetches once with the declared user agent, caches for everyone, and follows redirects through the guard", async () => {
    const log: string[] = [];
    const fetcher = site({
      "https://short.example/m": { status: 301, headers: { location: "https://glass.example/why-marbles-roll" } },
      "https://glass.example/why-marbles-roll": ARTICLE,
    }, log);
    const first = await fetchSnapshot(env, "https://short.example/m", fetcher);
    expect(first!.final_url).toBe("https://glass.example/why-marbles-roll");
    expect(first!.title).toBe("Why marbles roll");
    expect(log.every((l) => l.endsWith(BOT_UA))).toBe(true);
    const again = await fetchSnapshot(env, "https://short.example/m", fetcher);
    expect(again!.fetched_at).toBe(first!.fetched_at);
    expect(log.length).toBe(2);
    expect(await cachedSnapshot(env, "https://short.example/m?utm_source=x")).not.toBeNull();
  });

  it("never fetches an internal address, directly or by redirect", async () => {
    const log: string[] = [];
    expect(await fetchSnapshot(env, "http://169.254.169.254/latest/meta-data", site({}, log))).toBeNull();
    const sneaky = site({ "https://redirector.example/x": { status: 302, headers: { location: "http://127.0.0.1:8080/admin" } } }, log);
    expect(await fetchSnapshot(env, "https://redirector.example/x", sneaky)).toBeNull();
    expect(log.some((l) => l.includes("127.0.0.1") || l.includes("169.254"))).toBe(false);
  });

  it("lets the page the client has fill a bot wall, without caching it for others", async () => {
    const walled = site({ "https://walled.example/item": { status: 403, body: "<html><title>Just a moment...</title></html>" } });
    const worker = await fetchSnapshot(env, "https://walled.example/item", walled);
    const page = snapshotFromPage({ url: "https://walled.example/item", title: "The real title", og: { "og:image": "https://walled.example/i.jpg", "og:url": "https://walled.example/item" } }, "https://walled.example/item");
    const merged = mergeSnapshots(worker, page)!;
    expect(merged.title).toBe("The real title");
    expect(merged.images[0]).toBe("https://walled.example/i.jpg");
    expect(merged.source).toBe("both");
    expect((await cachedSnapshot(env, "https://walled.example/item"))!.title).toBe("Just a moment...");
  });
});

describe("resolvers on the snapshot", () => {
  it("turns any page into a titled, imaged link with both URLs as aliases", async () => {
    const fetcher = site({ "https://glass.example/why-marbles-roll?utm_source=feed": ARTICLE });
    const [c] = await resolveHint(env, null, { type: LD, hint: { url: "https://glass.example/why-marbles-roll?utm_source=feed" } }, { fetcher });
    expect(c).toMatchObject({ media_type: "text/uri-list", title: "Why marbles roll", subtitle: "Glass Weekly · A short history of glass toys.", confidence: 0.85 });
    expect(c!.aliases).toEqual(["https://www.glass.example/why-marbles-roll", "https://glass.example/why-marbles-roll"]);
    expect(c!.entity_input).toMatchObject({ body: "https://www.glass.example/why-marbles-roll", image: "https://glass.example/img/marbles.jpg" });
  });

  it("no longer calls an ordinary page a product", async () => {
    const fetcher = site({ "https://glass.example/plain": ARTICLE });
    const [c] = await resolveHint(env, null, { type: LD, hint: { url: "https://glass.example/plain" } }, { fetcher });
    expect(c!.media_type).toBe("text/uri-list");
  });

  it("takes any JSON-LD type the catalog knows as itself, cleaned, with its image", async () => {
    const fetcher = site({ "https://films.example/heat": MOVIE });
    const [c] = await resolveHint(env, null, { type: LD, hint: { url: "https://films.example/heat" } }, { fetcher });
    expect(c).toMatchObject({ media_type: LD, subtype: "Movie", title: "Heat", confidence: 0.9 });
    const body = JSON.parse(c!.entity_input!.body) as Record<string, unknown>;
    expect(body.director).toEqual({ "@type": "Person", name: "Michael Mann" });
    expect(body.review).toBeUndefined();
    expect(body.aggregateRating).toBeUndefined();
    expect(body.url).toBe("https://films.example/heat");
    expect(c!.entity_input!.image).toBe("https://img.films.example/heat-poster.jpg");
  });

  it("uses the page the extension sends when the site refuses the Worker", async () => {
    const fetcher = site({ "https://walled.example/game": { status: 403, body: "<title>Just a moment...</title>" } });
    const jsonld = [JSON.stringify({ "@type": "VideoGame", name: "Golden Sun", gamePlatform: "Game Boy Advance", image: "https://walled.example/gs.jpg" })];
    const [c] = await resolveHint(env, null, { type: LD, hint: { url: "https://walled.example/game", page: { url: "https://walled.example/game", title: "Golden Sun", jsonld } } }, { fetcher });
    expect(c).toMatchObject({ subtype: "VideoGame", title: "Golden Sun" });
    expect(c!.entity_input!.image).toBe("https://walled.example/gs.jpg");
  });

  it("skips the fetch entirely when the client's page is enough", async () => {
    const log: string[] = [];
    const fetcher = site({}, log);
    const [c] = await resolveHint(env, null, { type: LD, hint: { url: "https://quiet.example/post", page: { url: "https://quiet.example/post", title: "Quiet post", og: { "og:image": "https://quiet.example/p.jpg" } } } }, { fetcher });
    expect(c).toMatchObject({ media_type: "text/uri-list", title: "Quiet post" });
    expect(log).toEqual([]);
  });
});

describe("walls and error pages", () => {
  it("lend no title or image, and an Amazon robot check falls back to the item number", async () => {
    const fetcher = site({
      "https://www.amazon.com/dp/B0BSHF7WHW": `<html><head><title>Amazon.com</title><meta property="og:image" content="https://m.media-amazon.com/share-icon.png"></head></html>`,
      "https://github.com/private/repo": { status: 404, body: `<html><head><title>Build software better, together</title></head></html>` },
    });
    const [amazon] = await resolveHint(env, null, { type: LD, hint: { url: "https://www.amazon.com/dp/B0BSHF7WHW" } }, { fetcher });
    expect(amazon).toMatchObject({ subtype: "Product", title: "Amazon B0BSHF7WHW", confidence: 0.3 });
    expect(amazon!.entity_input!.image).toBeUndefined();
    const [repo] = await resolveHint(env, null, { type: LD, hint: { url: "https://github.com/private/repo" } }, { fetcher });
    expect(repo).toMatchObject({ media_type: "text/uri-list", title: "github.com/private/repo", confidence: 0.5 });
    expect(repo!.entity_input!.image).toBeUndefined();
  });

  it("with the extension's page, the walled product arrives with its real name", async () => {
    const fetcher = site({ "https://www.amazon.com/dp/B0CHX1W1XY": `<html><head><title>Amazon.com</title></head></html>` });
    const [c] = await resolveHint(env, null, { type: LD, hint: { url: "https://www.amazon.com/dp/B0CHX1W1XY", page: { url: "https://www.amazon.com/dp/B0CHX1W1XY", title: "Keychron Q1 Pro", og: { "og:image": "https://m.media-amazon.com/images/I/q1.jpg" } } } }, { fetcher });
    expect(c).toMatchObject({ subtype: "Product", title: "Keychron Q1 Pro" });
    expect(c!.aliases![0]).toBe("asin:B0CHX1W1XY");
    expect(c!.entity_input!.image).toBe("https://m.media-amazon.com/images/I/q1.jpg");
  });
});

describe("previews from the page", () => {
  it("copies the offered image for a link, which names none in its bytes", async () => {
    const owner = await makePerson("linker");
    const stored = await putEntity(env, { mediaType: "text/uri-list", bytes: new TextEncoder().encode("https://glass.example/why-marbles-roll"), title: "Why marbles roll", ownerId: owner.id });
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const fetcher: typeof fetch = async (input) => (String(input) === "https://glass.example/img/marbles.jpg" ? new Response(png, { headers: { "content-type": "image/png" } }) : new Response("no", { status: 404 }));
    const key = await fetchPreview({ ...env, PREVIEW_FETCH: "1" }, stored.entity, fetcher, "https://glass.example/img/marbles.jpg");
    expect(key).toBe(`preview/${stored.entity.id}/card`);
    // Only https images are copied.
    expect(await fetchPreview({ ...env, PREVIEW_FETCH: "1" }, { ...stored.entity, id: "other", preview_key: null }, fetcher, "http://glass.example/insecure.jpg")).toBeNull();
  });
});

describe("the bot page", () => {
  it("says who MenagerieBot is", async () => {
    const res = await agentsApp().request("https://menagerie.test/bot", {}, env);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("MenagerieBot/1.0");
  });
});
