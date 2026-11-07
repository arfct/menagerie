import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminApp } from "../src/admin/routes";
import { anchorsOf } from "../src/entities/anchors";
import { backfillAnchors } from "../src/entities/backfill";
import { putEntity } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";

// Plan 55's backfill: things stored before anchors were synced on save get
// them in bounded batches, resumable from a cursor, and a second run fetches
// nothing for things already current.

/** Wikipedia's summary and each place's own site; anything else refused. Every request is logged. */
function world(log: string[]): typeof fetch {
  return async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    log.push(url);
    const wiki = /^https:\/\/en\.wikipedia\.org\/api\/rest_v1\/page\/summary\/(.+)$/.exec(url);
    if (wiki) return Response.json({ title: decodeURIComponent(wiki[1]!).replace(/_/g, " "), extract: `${wiki[1]} is a place in the test world, described at length.` });
    const site = /^https:\/\/([a-z0-9-]+)\.example\/$/.exec(url);
    if (site) return new Response(`<title>${site[1]}</title><meta property="og:title" content="${site[1]}"><meta property="og:description" content="The ${site[1]} home page.">`, { headers: { "content-type": "text/html" } });
    throw new TypeError(`fetch failed: ${url}`);
  };
}

let n = 0;
/** A place naming its own site and a Wikipedia article: two anchors, both readable in the test world. */
const place = (name: string, extra: Record<string, unknown> = {}) => {
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${++n}`;
  return putEntity(env, {
    mediaType: LD_JSON,
    subtype: "Place",
    bytes: new TextEncoder().encode(JSON.stringify({ "@context": "https://schema.org", "@type": "Place", name, url: `https://${slug}.example/`, sameAs: [`https://en.wikipedia.org/wiki/${slug}`], ...extra })),
    title: name,
    aliases: [],
    ownerId: "someone",
  }).then((r) => r.entity.id);
};
/** A thing whose data names no anchor at all. */
const plain = (name: string) =>
  putEntity(env, { mediaType: LD_JSON, subtype: "Thing", bytes: new TextEncoder().encode(JSON.stringify({ "@type": "Thing", name, identifier: `plain-${++n}` })), title: name, aliases: [], ownerId: "someone" }).then((r) => r.entity.id);

/** Runs batches to the end, as the script does. */
async function drain(opts: { limit?: number; fetcher?: typeof fetch; dry?: boolean }) {
  const calls = [];
  let cursor: string | null = null;
  do {
    const r = await backfillAnchors(env, { ...opts, cursor });
    calls.push(r);
    cursor = r.cursor;
  } while (cursor);
  return calls;
}

beforeEach(() => vi.stubGlobal("fetch", world([])));
afterEach(() => vi.unstubAllGlobals());

describe("the anchors backfill", () => {
  it("counts what is behind in a dry run, syncs it in bounded batches, and fetches nothing the second time", async () => {
    const places = [await place("Tartine"), await place("Zuni Cafe"), await place("Swan Oyster Depot"), await place("Liholiho"), await place("Nopa")];
    const none = await plain("A note with no links");

    // Dry: every place is behind, the plain thing is not, and nothing is fetched or written.
    const dryLog: string[] = [];
    const dry = await drain({ dry: true, fetcher: world(dryLog) });
    const behind = dry.flatMap((r) => r.behind ?? []);
    expect(behind).toEqual(expect.arrayContaining(places));
    expect(behind).not.toContain(none);
    expect(dryLog).toEqual([]);
    for (const id of places) expect(await anchorsOf(env, id)).toEqual([]);

    // Two at a time: each call syncs at most two, hands back a cursor, and the last one says done.
    const log: string[] = [];
    const calls = await drain({ limit: 2, fetcher: world(log) });
    expect(calls.every((r) => r.processed <= 2)).toBe(true);
    expect(calls.reduce((s, r) => s + r.processed, 0)).toBe(behind.length);
    expect(calls.at(-1)).toMatchObject({ cursor: null, remaining: 0 });
    expect(calls.slice(0, -1).every((r) => r.cursor && r.remaining > 0)).toBe(true);
    for (const id of places) {
      const kept = await anchorsOf(env, id);
      expect(kept.map((a) => a.kind).sort()).toEqual(["web", "wikipedia"]);
      expect(kept.every((a) => a.fetched_at && a.title)).toBe(true);
    }
    expect(await anchorsOf(env, none)).toEqual([]);

    // Again: everything is current, so nothing is synced and nothing leaves the Worker.
    const again: string[] = [];
    const second = await drain({ limit: 2, fetcher: world(again) });
    expect(second.reduce((s, r) => s + r.processed, 0)).toBe(0);
    expect(again).toEqual([]);
    expect((await drain({ dry: true })).flatMap((r) => r.behind ?? [])).toEqual([]);
  });

  it("stops starting syncs once its time is spent, and the next call picks up where it stopped", async () => {
    const ids = [await place("Delfina"), await place("State Bird")];
    let t = 0;
    // Each sync "takes" the whole budget, so a call does exactly one.
    const first = await backfillAnchors(env, { limit: 25, budgetMs: 1000, fetcher: world([]), now: () => (t += 600) });
    expect(first.processed).toBe(1);
    expect(first.cursor).toBeTruthy();
    const rest = await drain({ fetcher: world([]) });
    expect(rest.reduce((s, r) => s + r.processed, 0)).toBe(1);
    for (const id of ids) expect(await anchorsOf(env, id)).toHaveLength(2);
  });

  it("reads a week-old anchor again", async () => {
    const id = await place("Foreign Cinema");
    await drain({ fetcher: world([]) });
    await env.DB.prepare("UPDATE entity_anchor SET fetched_at = ? WHERE entity_id = ?").bind(new Date(Date.now() - 8 * 86_400_000).toISOString(), id).run();
    const log: string[] = [];
    const calls = await drain({ fetcher: world(log) });
    expect(calls.reduce((s, r) => s + r.processed, 0)).toBe(1);
    expect(log.some((u) => u.includes("foreign-cinema"))).toBe(true);
  });
});

describe("POST /admin/backfill/anchors", () => {
  const TOKEN = "t".repeat(40);
  const ask = (e: typeof env & { ADMIN_TOKEN?: string }, auth?: string, q = "") => adminApp().request(`http://localhost/admin/backfill/anchors${q}`, { method: "POST", headers: auth ? { authorization: auth } : {} }, e);

  it("is a 404 without the operator token, and one batch with it", async () => {
    await place("Mission Chinese");
    expect((await ask(env, `Bearer ${TOKEN}`)).status).toBe(404); // no ADMIN_TOKEN set
    const withToken = { ...env, ADMIN_TOKEN: TOKEN };
    expect((await ask(withToken)).status).toBe(404);
    expect((await ask(withToken, "Bearer wrong")).status).toBe(404);
    expect((await ask({ ...env, ADMIN_TOKEN: "short" }, "Bearer short")).status).toBe(404);
    expect((await ask(withToken, `Bearer ${TOKEN}`, "?limit=0")).status).toBe(400);
    const res = await ask(withToken, `Bearer ${TOKEN}`, "?dry=1");
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ processed: 0, failed: 0, cursor: null, remaining: 0 });
    expect((body.behind as string[]).length).toBeGreaterThan(0);
  });
});
