#!/usr/bin/env node
// Creates the @menagerie account's example collections (#129; plans/62,
// item 4.1) from worker/scripts/menagerie-collections.json, through the
// public API, so it runs the same against a local server and production.
// Safe to run again: a collection whose slug the account already has is
// left as it is.
//
// Locally (the dev server with DEV_LOGIN=1 signs in as the handle; nothing
// else is needed):
//   node worker/scripts/seed-menagerie.mjs --dev --origin http://localhost:5173
//
// Production (an owner task, plans/owner-tasks.md): sign in as the account,
// make its handle `menagerie`, create a personal access token under
// Settings with write:collections, write:social, and share, then
//   MENAGERIE_TOKEN=mfyi_... node worker/scripts/seed-menagerie.mjs --origin https://menagerie.fyi --resolve-places
//
// --resolve-places looks each place up first (the Places key is set in
// production) and keeps the JSON's entity when nothing settles.
// --file <path> reads another JSON file of the same shape.
// --dry prints what would be made without writing.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const origin = opt("origin", "http://localhost:5173").replace(/\/$/, "");
const file = opt("file", join(dirname(fileURLToPath(import.meta.url)), "menagerie-collections.json"));
const dev = args.includes("--dev");
const dry = args.includes("--dry");
const resolvePlaces = args.includes("--resolve-places");
const seed = JSON.parse(readFileSync(file, "utf8"));

/** Headers for every call: a bearer token, or the dev session's cookie. */
async function credentials() {
  if (dev) {
    const res = await fetch(`${origin}/api/auth/dev`, { method: "POST", redirect: "manual", headers: { "content-type": "application/json", origin }, body: JSON.stringify({ handle: seed.handle }) });
    const cookie = res.headers.getSetCookie?.().map((c) => c.split(";")[0]).join("; ");
    if (res.status !== 302 || !cookie) throw new Error(`Dev sign-in answered ${res.status}; is DEV_LOGIN=1 set and the origin localhost?`);
    return { cookie, origin };
  }
  const token = process.env.MENAGERIE_TOKEN;
  if (!token) throw new Error("Set MENAGERIE_TOKEN to a personal access token of the @menagerie account, or pass --dev for a local server.");
  return { authorization: `Bearer ${token}` };
}

let auth = {};
async function api(method, path, body) {
  const res = await fetch(`${origin}/api${path}`, { method, headers: { ...auth, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

/** An item as add_items takes it: the entity's body as text, and a place looked up first when asked. */
async function itemInput(item) {
  const { section: _section, place_hint, ...rest } = item;
  if (rest.entity && typeof rest.entity.body !== "string") rest.entity = { ...rest.entity, body: JSON.stringify(rest.entity.body) };
  if (resolvePlaces && place_hint) {
    const found = await api("POST", "/entities/resolve", { type: "application/ld+json", subtype: "Place", hint: place_hint }).catch(() => null);
    const best = found?.candidates?.[0];
    const settled = best && best.confidence >= 0.9 && !best.same_name;
    if (settled && best.entity_id) return { entity_id: best.entity_id, ...(rest.note ? { note: rest.note } : {}) };
    if (settled && best.entity_input) return { entity: best.entity_input, ...(rest.note ? { note: rest.note } : {}) };
    console.log(`  ${place_hint.text}: not settled by the lookup, kept as written`);
  }
  return rest;
}

async function main() {
  if (!dry) auth = await credentials();
  const me = dry ? { handle: seed.handle } : await api("GET", "/me");
  if (me.handle !== seed.handle) throw new Error(`Signed in as @${me.handle}, not @${seed.handle}. Change the account's handle first.`);
  if (seed.profile && !dry) await api("PATCH", "/me", seed.profile);
  const have = dry ? [] : (await api("GET", "/collections")).items ?? [];

  for (const c of seed.collections) {
    if (have.some((x) => x.slug === c.slug)) {
      console.log(`/@${seed.handle}/${c.slug}: already there, left as it is`);
      continue;
    }
    const { items, description, sections, ...fields } = c;
    // With sections, the description is the first section's header (plans/30).
    const laid = sections ? sections.map((s, i) => (i === 0 && description ? { ...s, header: `${description}\n\n${s.header ?? ""}`.trim() } : s)) : undefined;
    const input = { ...fields, ...(laid ? { sections: laid } : { description }) };
    if (dry) {
      console.log(`would make /@${seed.handle}/${c.slug} with ${items.length} things`);
      continue;
    }
    const made = await api("POST", "/collections", input);
    // Items go in by section, in order.
    const runs = [];
    for (const item of items) {
      const section = item.section ?? null;
      if (runs.length && runs[runs.length - 1].section === section) runs[runs.length - 1].items.push(item);
      else runs.push({ section, items: [item] });
    }
    let added = 0;
    for (const run of runs) {
      const inputs = [];
      for (const item of run.items) inputs.push(await itemInput(item));
      const r = await api("POST", `/collections/${made.id}/items`, { items: inputs, ...(run.section ? { section: run.section } : {}) });
      added += r.added.length;
      for (const u of r.unresolved ?? []) console.log(`  item ${u.index} in ${run.section ?? "the first section"} did not resolve`);
    }
    console.log(`/@${seed.handle}/${c.slug}: made, ${added} of ${items.length} things, ${c.visibility ?? "private"}`);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
