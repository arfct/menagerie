// Prints the SQL that seeds link_source (plans/56) from
// src/entities/link-sources-seed.ts, so the migrations and the code's copy
// start equal. Run: node scripts/link-sources-sql.mjs prints an INSERT for
// every source; with --update kind,kind it prints an UPDATE of every column
// for those sources instead (migration 0034, plans/68).
import { SEED_SOURCES } from "../src/entities/link-sources-seed.ts";

const q = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const at = process.argv.indexOf("--update");
const only = at >= 0 ? new Set((process.argv[at + 1] ?? "").split(",")) : null;
const stamp = only ? "2026-11-21T00:00:00.000Z" : "2026-11-07T00:00:00.000Z";
for (const s of SEED_SOURCES) {
  const cols = { kind: s.kind, site: s.site, rules: JSON.stringify(s.rules), types: s.types ? JSON.stringify(s.types) : null, read: JSON.stringify(s.read), rating_scale: s.rating_scale, about_rank: s.about_rank, position: s.position, wikidata_property: s.wikidata_property, title_pattern: s.title_pattern };
  if (only) {
    if (!only.has(s.kind)) continue;
    const { kind, ...rest } = cols;
    console.log(`UPDATE link_source SET ${Object.entries(rest).map(([k, v]) => `${k} = ${q(v)}`).join(", ")}, updated_at = '${stamp}' WHERE kind = ${q(kind)};`);
  } else {
    console.log(`INSERT INTO link_source (${Object.keys(cols).join(", ")}, updated_at) VALUES (${Object.values(cols).map(q).join(", ")}, '${stamp}');`);
  }
}
