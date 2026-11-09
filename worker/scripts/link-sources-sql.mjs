// Prints the INSERT statements that seed link_source (plans/56) from
// src/entities/link-sources-seed.ts, so the migration and the code's copy
// start equal. Run: node scripts/link-sources-sql.mjs
import { SEED_SOURCES } from "../src/entities/link-sources-seed.ts";

const q = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
for (const s of SEED_SOURCES) {
  const cols = [s.kind, s.site, JSON.stringify(s.rules), s.types ? JSON.stringify(s.types) : null, JSON.stringify(s.read), s.rating_scale, s.about_rank, s.position];
  console.log(`INSERT INTO link_source (kind, site, rules, types, read, rating_scale, about_rank, position, updated_at) VALUES (${cols.map(q).join(", ")}, '2026-11-07T00:00:00.000Z');`);
}
