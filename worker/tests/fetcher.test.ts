import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { applyCanonicalPage, recallMapsPreview } from "../src/entities/page";
import { getEntity, putEntity } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";
import { fetchSnapshot } from "../src/pages/snapshot";
import { resolveHint } from "../src/resolvers";
import { mapsPreviewUrl } from "../src/resolvers/google";

// Plan 39: the page fetcher on Netlify, the second source after the phone.
// Google's Maps pages go to it, never to the Worker's own fetch; a page that
// walls the Worker off is asked for again through it; and what it reads of a
// place is checked against the place and remembered.

const FETCHER = "https://fetcher.test/fetch";
const relayed = { ...env, OG_FETCHER_URL: FETCHER, OG_FETCHER_TOKEN: "t0ken", GOOGLE_PLACES_API_KEY: "test-key" };
const CID = "13828155653781695479";
const PLACE = { id: "ChIJdelaurenti", displayName: { text: "DeLaurenti Food & Wine" }, formattedAddress: "1435 1st Ave, Seattle, WA 98101", googleMapsUri: `https://maps.google.com/?cid=${CID}` };
const PREVIEW_HTML = `<meta content="DeLaurenti Food &amp; Wine · 4.7★(702) · Gourmet grocery store" property="og:title"><meta content="https://lh3.googleusercontent.com/gps-cs-s/delaurenti=w900" property="og:image"><meta content="1435 1st Ave, Seattle, WA 98101" property="og:description">`;

/** Google's search, the fetcher (which must carry the token), and anything else refused; every address is logged. */
function world(opts: { relay?: (url: string) => object | null; sites?: Record<string, Response>; places?: object[] } = {}, log: string[] = []): typeof fetch {
  return async (input, init) => {
    const url = String(input);
    log.push(url);
    if (url.endsWith("/places:searchText")) return Response.json({ places: opts.places ?? [PLACE] });
    if (url === FETCHER) {
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer t0ken");
      const asked = JSON.parse(String(init?.body)) as { url: string; html: boolean };
      expect(asked.html).toBe(true);
      log.push(`relay:${asked.url}`);
      const answer = opts.relay?.(asked.url);
      return answer ? Response.json(answer) : Response.json({ error: "fetch" }, { status: 422 });
    }
    const site = opts.sites?.[url];
    if (site) return site;
    if (url.includes("google.com")) throw new Error(`the Worker must not load a Google page itself: ${url}`);
    throw new TypeError("fetch failed");
  };
}

const page = (html: string, finalUrl = mapsPreviewUrl(CID)) => ({ final_url: finalUrl, status: 200, content_type: "text/html", html });

describe("the fetcher", () => {
  it("reads a place's Maps page for its rating and photo when no phone sent one, and remembers it", async () => {
    const log: string[] = [];
    const [c] = await resolveHint(relayed, null, { type: LD_JSON, hint: { text: "DeLaurenti" }, subtype: "Place" }, { fetcher: world({ relay: (u) => (u === mapsPreviewUrl(CID) ? page(PREVIEW_HTML) : null) }, log) });
    expect(c!.page).toMatchObject({ rating: 4.7, rating_count: 702 });
    expect(c!.entity_input!.image).toBe("https://lh3.googleusercontent.com/gps-cs-s/delaurenti=w900");
    expect(log).toContain(`relay:${mapsPreviewUrl(CID)}`);
    expect((await recallMapsPreview(env, CID))!.preview.rating).toBe(4.7);
  });

  it("ignores a page that names another place", async () => {
    const other = PREVIEW_HTML.replace("DeLaurenti Food &amp; Wine", "Someplace Else");
    const [c] = await resolveHint(relayed, null, { type: LD_JSON, hint: { text: "x" }, subtype: "Place" }, { fetcher: world({ places: [{ ...PLACE, googleMapsUri: "https://maps.google.com/?cid=555" }], relay: () => page(other, mapsPreviewUrl("555")) }) });
    expect(c!.page!.rating).toBeNull();
  });

  it("brings a stored place up to its Maps page when it is stored, with no phone involved", async () => {
    const body = JSON.stringify({ "@context": "https://schema.org", "@type": "Place", name: "DeLaurenti Food & Wine", sameAs: `https://maps.google.com/?cid=${CID}9` });
    const { entity } = await putEntity(env, { mediaType: LD_JSON, subtype: "Place", bytes: new TextEncoder().encode(body), title: "DeLaurenti Food & Wine", aliases: [], ownerId: "someone" });
    await applyCanonicalPage(relayed, (await getEntity(env, entity.id))!, null, world({ relay: (u) => (u === mapsPreviewUrl(`${CID}9`) ? page(PREVIEW_HTML, u) : null) }));
    expect(await getEntity(env, entity.id)).toMatchObject({ page_rating: 4.7, page_rating_count: 702, preview_origin: "page" });
  });

  it("asks again from outside Cloudflare for a page that walls the Worker off, and keeps the Worker's own when it is fine", async () => {
    const walled = new Response("<title>Just a moment...</title>", { status: 403, headers: { "content-type": "text/html" } });
    const real = page('<title>Kettle</title><meta property="og:image" content="https://shop.example/kettle.jpg">', "https://shop.example/kettle");
    const snap = await fetchSnapshot(relayed, "https://shop.example/kettle", world({ sites: { "https://shop.example/kettle": walled }, relay: () => real }), { refresh: true });
    expect(snap).toMatchObject({ title: "Kettle", status: 200, source: "relay", images: ["https://shop.example/kettle.jpg"] });
    const log: string[] = [];
    const fine = new Response("<title>Open page</title>", { status: 200, headers: { "content-type": "text/html" } });
    const own = await fetchSnapshot(relayed, "https://open.example/", world({ sites: { "https://open.example/": fine } }, log), { refresh: true });
    expect(own).toMatchObject({ title: "Open page", source: "worker" });
    expect(log.some((u) => u.startsWith("relay:"))).toBe(false);
  });

  it("does nothing when it isn't set up", async () => {
    const [c] = await resolveHint({ ...env, GOOGLE_PLACES_API_KEY: "test-key" }, null, { type: LD_JSON, hint: { text: "x" }, subtype: "Place" }, { fetcher: world({ places: [{ ...PLACE, googleMapsUri: "https://maps.google.com/?cid=4242" }] }) });
    expect(c!.page!.rating).toBeNull();
  });
});
