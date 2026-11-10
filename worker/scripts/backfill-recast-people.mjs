#!/usr/bin/env node
// Runs the Recast people backfill (plans/60) to the end: POSTs one batch at a time
// to /admin/backfill/recast-people, waits between batches, and resumes from the
// cursor each batch returns. Safe to stop and run again: a Recast whose
// people all have records with pictures is skipped without any outside fetch.
//
//   ADMIN_TOKEN=… node worker/scripts/backfill-recast-people.mjs --origin https://menagerie.fyi [--dry] [--limit 10] [--pause 3] [--cursor <id>]
//
// --dry counts what is behind without fetching or writing anything.
// --cursor resumes after an id a previous run printed.

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const origin = opt("origin", "http://localhost:5173").replace(/\/$/, "");
const limit = Number(opt("limit", "10"));
const pauseMs = Number(opt("pause", "3")) * 1000;
const dry = args.includes("--dry");
let cursor = opt("cursor", null);
const token = process.env.ADMIN_TOKEN;
if (!token) {
  console.error("Set ADMIN_TOKEN to the Worker's ADMIN_TOKEN secret.");
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function batch() {
  const q = new URLSearchParams({ limit: String(limit) });
  if (cursor) q.set("cursor", cursor);
  if (dry) q.set("dry", "1");
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`${origin}/admin/backfill/recast-people?${q}`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
      if (res.status === 404) throw Object.assign(new Error("404: wrong ADMIN_TOKEN, or the Worker has none"), { fatal: true });
      if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
      return await res.json();
    } catch (err) {
      if (err.fatal || attempt >= 4) throw err;
      console.warn(`  retry ${attempt} after: ${err.message}`);
      await sleep(5000 * attempt);
    }
  }
}

const total = { calls: 0, scanned: 0, processed: 0, failed: 0, behind: 0, created: 0, unrecorded: null };
try {
  do {
    const r = await batch();
    total.calls++;
    total.scanned += r.scanned;
    total.processed += r.processed;
    total.failed += r.failed;
    total.behind += r.behind?.length ?? 0;
    total.created += r.created ?? 0;
    total.unrecorded = r.unrecorded;
    cursor = r.cursor;
    console.log(`${dry ? "dry " : ""}batch ${total.calls}: scanned ${r.scanned}, ${dry ? `behind ${r.behind.length}` : `made ${r.processed} (${r.failed} failed)`}, remaining ${r.remaining}, ids with no record ${r.unrecorded}, cursor ${cursor ?? "done"}`);
    if (cursor && !dry) await sleep(pauseMs);
  } while (cursor);
} catch (err) {
  console.error(`Stopped: ${err.message}`);
  if (cursor) console.error(`Resume with --cursor ${cursor}`);
  console.log(JSON.stringify(total));
  process.exit(1);
}
console.log(JSON.stringify(total));
