import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { anchorsFromData, imdbTitle, ownSite, previewFromWikipedia, wikipediaSummaryUrl } from "../src/entities/anchors";
import { putEntity } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";
import { aggregateSources } from "../app/lib/sources";
import { call, type Json } from "./helpers";

// Plan 55: link previews for every thing that has a page, a place's own
// website among them, read on the Links tab's first open, and gathered into
// one view that says which source each part came from.

const placeBody = (extra: Record<string, unknown>) => JSON.stringify({ "@context": "https://schema.org", "@type": "Place", name: "Hardy Coffee Co.", address: "1031 Jones St, Omaha, NE 68102, USA", additionalType: "coffee_shop", ...extra });
let n = 0;
const place = (extra: Record<string, unknown>) =>
  putEntity(env, { mediaType: LD_JSON, subtype: "Place", bytes: new TextEncoder().encode(placeBody({ identifier: `test-place-${++n}`, ...extra })), title: "Hardy Coffee Co.", aliases: [], ownerId: "someone" });

const SITE = "https://hardycoffee.example/";
const WIKI = "https://en.wikipedia.org/wiki/Hardy_Coffee";
const siteHtml = `<html><head><title>Hardy Coffee Co. - Omaha</title><meta property="og:site_name" content="Hardy Coffee"><meta property="og:title" content="Hardy Coffee Co."><meta property="og:description" content="A small batch roaster and bakery."><meta property="og:image" content="https://hardycoffee.example/hero.jpg"></head></html>`;
const summary = { title: "Hardy Coffee", extract: "Hardy Coffee is a coffee roaster in Omaha, Nebraska.", thumbnail: { source: "https://upload.wikimedia.org/hardy.jpg", width: 320, height: 240 } };

afterEach(() => vi.unstubAllGlobals());

describe("link previews", () => {
  it("names a place's Maps page, its sameAs links, and its own website as anchors", () => {
    const got = anchorsFromData({ media_type: LD_JSON, subtype: "Place", title: "x", body: placeBody({ sameAs: ["https://maps.google.com/?cid=6189485121024181892&g_mp=abc", WIKI], url: "http://hardycoffee.com/" }) }, []);
    expect(got.map((a) => [a.kind, a.url])).toEqual([
      ["google-maps", "https://maps.google.com/?cid=6189485121024181892"],
      ["wikipedia", WIKI],
      ["web", "https://hardycoffee.com/"],
    ]);
  });

  it("leaves out social pages as a thing's website", () => {
    expect(ownSite("https://www.instagram.com/hardycoffee")).toBeNull();
    expect(ownSite("http://facebook.com/x")).toBeNull();
    expect(ownSite("http://www.dolcebakes.com/#menu")).toMatchObject({ kind: "web", url: "https://www.dolcebakes.com/", site: "dolcebakes.com" });
  });

  it("reads IMDb's rating out of the title its link preview gives", () => {
    expect(imdbTitle("The Shawshank Redemption (1994) ⭐ 9.3 | Drama")).toEqual({ title: "The Shawshank Redemption (1994)", rating: 9.3 });
    expect(imdbTitle("Coyote vs. Acme (2026)")).toEqual({ title: "Coyote vs. Acme (2026)", rating: null });
  });

  it("reads Wikipedia's summary for the lead's first lines", () => {
    expect(wikipediaSummaryUrl(WIKI)).toBe("https://en.wikipedia.org/api/rest_v1/page/summary/Hardy_Coffee");
    expect(previewFromWikipedia(summary)).toMatchObject({ title: "Hardy Coffee", description: summary.extract, image_src: summary.thumbnail.source, image_width: 320 });
  });

  it("reads a place's links on the Links tab's first open", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      asked.push(url);
      if (url === SITE) return new Response(siteHtml, { headers: { "content-type": "text/html" } });
      if (url === wikipediaSummaryUrl(WIKI)) return Response.json(summary);
      return new Response("no", { status: 404 });
    });
    const { entity } = await place({ sameAs: WIKI, url: SITE });
    const res = await call("GET", `/entities/${entity.id}/anchors`);
    expect(res.status).toBe(200);
    expect(res.json.syncing).toBe(false);
    const anchors = res.json.anchors as Json[];
    expect(anchors.map((a) => [a.kind, a.title])).toEqual([
      ["wikipedia", "Hardy Coffee"],
      ["web", "Hardy Coffee Co."],
    ]);
    expect(anchors[0]).toMatchObject({ description: summary.extract, site_name: "Wikipedia" });
    expect(anchors[1]).toMatchObject({ site_name: "Hardy Coffee", description: "A small batch roaster and bakery." });
    // Read once: the second open asks nothing.
    const before = asked.length;
    expect((await call("GET", `/entities/${entity.id}/anchors`)).json.anchors).toHaveLength(2);
    expect(asked.length).toBe(before);
  });

  it("gathers the sources into one view that says where each part came from", () => {
    const a = (o: Record<string, unknown>) => ({ url: "https://x.example/", kind: "web", domain: "x.example", site_name: null, title: null, description: null, image_url: null, image_width: null, image_height: null, image_grid: null, rating: null, rating_count: null, read_at: "2026-11-02T00:00:00Z", removable: false, ...o });
    const got = aggregateSources(
      { media_type: LD_JSON, subtype: "Place", body: placeBody({ telephone: "+1 402-934-7450", url: SITE }) },
      [
        a({ kind: "google-maps", url: "https://maps.google.com/?cid=1", domain: "maps.google.com", site_name: "Google Maps", title: "Hardy Coffee Co.", description: "Coffee shop · 1031 Jones St", rating: 4.7, rating_count: 812 }),
        a({ kind: "yelp", url: "https://www.yelp.com/biz/hardy", domain: "yelp.com", site_name: "Yelp", description: "Specialties: espresso.", rating: 4.5, rating_count: 120 }),
        a({ kind: "wikipedia", url: WIKI, domain: "en.wikipedia.org", site_name: "Wikipedia", description: summary.extract }),
        a({ kind: "web", url: SITE, domain: "hardycoffee.example", site_name: "Hardy Coffee", description: "A small batch roaster and bakery." }),
      ] as never,
    );
    expect(got.about).toMatchObject({ text: summary.extract, site: "Wikipedia" });
    expect(got.ratings.map((r) => [r.site, r.rating, r.count, r.scale])).toEqual([["Google Maps", 4.7, 812, 5], ["Yelp", 4.5, 120, 5]]);
    expect(got.facts.map((f) => [f.label, f.value])).toEqual([["Category", "Coffee shop"], ["Address", "1031 Jones St, Omaha, NE 68102, USA"], ["Phone", "+1 402-934-7450"], ["Website", "hardycoffee.example"]]);
  });
});
