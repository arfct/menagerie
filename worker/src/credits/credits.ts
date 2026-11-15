import type { Env } from "../../workers/env";
import { SYSTEM_OWNER, addAliases, getAliases, type EntityRow } from "../entities/store";
import { articleKey, articleSection, cached, enwikiTitle, getItems, itemByStatement, itemsForArticles, label, statements, type WikidataItem } from "../wikidata/client";
import { imagesForItems } from "../wikidata/portraits";
import { ensurePerson } from "../wikidata/things";
import { castSection, parseCast } from "./cast";

// credits (plans/58, decision 4): who did what on a creative work. Wikidata
// gives the people by role; for a film or series, the English Wikipedia
// article's Cast section gives the credit order and the characters' names.
// Cast members the article lacks (an uncredited cameo) follow its rows.
// Each person with a Wikidata item has a shared Person, found or made here.

export type CreditRole = "actor" | "director" | "author" | "performer" | "composer";

export interface Credit {
  role: CreditRole;
  characterName?: string;
  person: { name: string; sameAs: string | null; image?: string | null };
  uncredited?: boolean;
  order: number;
  source: string;
}

/** Wikidata's credit properties, in the order roles are answered. */
export const ROLE_PROPERTIES: [CreditRole, string][] = [
  ["actor", "P161"],
  ["director", "P57"],
  ["author", "P50"],
  ["performer", "P175"],
  ["composer", "P86"],
];

export const CREDITS_TTL_MS = 30 * 86_400_000;

/**
 * How many shared Person rows one credits read may create (#228): the read
 * is `x-scope: read`, so what it writes is bounded and written as the
 * system. People past the budget are still credited by name and Wikidata
 * id, without a record; a later save that names them makes theirs.
 */
export const CREDIT_PEOPLE_BUDGET = 30;

const wikidataUrl = (id: string, property?: string) => `https://www.wikidata.org/wiki/${id}${property ? `#${property}` : ""}`;
const articleUrl = (title: string) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}#Cast`;

/** A credited person: their Wikidata item when known, else the article's name alone. */
interface Draft {
  role: CreditRole;
  item: string | null;
  name: string;
  characterName?: string;
  uncredited?: boolean;
  source: string;
}

/**
 * The credits of a work's Wikidata item, as drafts: Wikidata's people by
 * role, with the article's cast first where it has one. Reads only; finds
 * no records.
 */
export async function creditsOfItem(fetcher: typeof fetch, work: WikidataItem): Promise<{ drafts: Draft[]; people: Map<string, WikidataItem> }> {
  // Each role's people, in statement order, with the character Wikidata names (P453).
  const byRole = ROLE_PROPERTIES.map(([role, p]) => ({
    role,
    property: p,
    rows: statements(work, p)
      .map((s) => ({ item: (s.mainsnak.datavalue?.value as { id?: string } | undefined)?.id ?? null, character: (s.qualifiers?.P453?.[0]?.datavalue?.value as { id?: string } | undefined)?.id ?? null }))
      .filter((r): r is { item: string; character: string | null } => Boolean(r.item)),
  }));
  // Wikidata keeps the same statement once per qualifier at times; one person once per role.
  for (const r of byRole) r.rows = r.rows.filter((x, i, all) => all.findIndex((y) => y.item === x.item) === i);
  const title = enwikiTitle(work);
  const cast = byRole[0]!.rows;
  const wikitext = title && cast.length ? await articleSection(fetcher, title, castSection) : null;
  const article = wikitext ? parseCast(wikitext) : [];

  const ids = new Set(byRole.flatMap((r) => r.rows.flatMap((x) => [x.item, ...(x.character ? [x.character] : [])])));
  let people = new Map((await getItems(fetcher, [...ids])).map((e) => [e.id, e]));
  // The article's actors: by their link to a cast member's article, else by name, else by the article's own item.
  const byTitle = new Map<string, string>();
  const byName = new Map<string, string>();
  for (const x of cast) {
    const e = people.get(x.item);
    if (!e) continue;
    const t = enwikiTitle(e);
    if (t) byTitle.set(articleKey(t), x.item);
    if (label(e)) byName.set(label(e)!.toLowerCase(), x.item);
  }
  const unmatched = article.filter((r) => r.link && !byTitle.has(articleKey(r.link)) && !byName.has(r.name.toLowerCase())).map((r) => r.link!);
  const linked = unmatched.length ? await itemsForArticles(fetcher, unmatched) : new Map<string, string>();
  const more = [...new Set(linked.values())].filter((id) => !people.has(id));
  if (more.length) people = new Map([...people, ...(await getItems(fetcher, more)).map((e) => [e.id, e] as const)]);

  const drafts: Draft[] = [];
  const seenActors = new Set<string>();
  for (const r of article) {
    const item = (r.link ? (byTitle.get(articleKey(r.link)) ?? linked.get(r.link)) : undefined) ?? byName.get(r.name.toLowerCase()) ?? null;
    if (item) seenActors.add(item);
    drafts.push({ role: "actor", item, name: r.name, ...(r.character ? { characterName: r.character } : {}), ...(r.uncredited ? { uncredited: true } : {}), source: articleUrl(title!) });
  }
  for (const { role, property, rows } of byRole) {
    for (const x of rows) {
      if (role === "actor" && seenActors.has(x.item)) continue;
      const e = people.get(x.item);
      const name = e ? label(e) : null;
      if (!name) continue;
      const character = x.character ? label(people.get(x.character) ?? { id: x.character }) : null;
      // In Wikidata's cast but not the article's: an uncredited part or a cameo.
      const uncredited = role === "actor" && article.length > 0;
      drafts.push({ role, item: x.item, name, ...(character ? { characterName: character } : {}), ...(uncredited ? { uncredited: true } : {}), source: wikidataUrl(work.id, property) });
    }
  }
  return { drafts, people };
}

/** The Wikidata item of a stored work: its `wikidata:` alias, else the item carrying its IMDb id, which is then added as an alias. */
export async function workItem(env: Env, row: EntityRow, fetcher: typeof fetch): Promise<string | null> {
  const aliases = await getAliases(env, row.id);
  const own = aliases.find((a) => /^wikidata:Q\d+$/.test(a));
  if (own) return own.slice("wikidata:".length);
  const imdb = aliases.find((a) => /^imdb:tt\d{7,8}$/.test(a));
  if (!imdb) return null;
  const id = await itemByStatement(fetcher, "P345", imdb.slice("imdb:".length));
  // The ids match: the row gains its Wikidata alias (plans/58, decision 3).
  if (id && row.scope === "") await addAliases(env, row.id, "", [`wikidata:${id}`]);
  return id;
}

/**
 * The credits of a stored work, cached per Wikidata item for 30 days. Each
 * person with an item gets a shared Person on the read that fills the
 * cache, found, or made by the system (no person owns it) while the
 * per-read budget lasts (#228).
 */
export async function getCredits(env: Env, row: EntityRow, fetcher: typeof fetch = fetch, budget = CREDIT_PEOPLE_BUDGET): Promise<Credit[]> {
  const id = await workItem(env, row, fetcher);
  if (!id) return [];
  const got = await cached<Credit[]>(env, "credits", `credits/v1/${id}`, CREDITS_TTL_MS, async () => {
    const [work] = await getItems(fetcher, [id]);
    if (!work) return null;
    const { drafts, people } = await creditsOfItem(fetcher, work);
    // Portraits for people without a Commons one: the English article's free lead image, one batched read.
    const fallback = await imagesForItems(env, fetcher, [...people.values()]);
    const orders = new Map<CreditRole, number>();
    const out: Credit[] = [];
    let left = budget;
    for (const d of drafts) {
      const order = (orders.get(d.role) ?? 0) + 1;
      orders.set(d.role, order);
      const item = d.item ? people.get(d.item) : undefined;
      let image: string | null = null;
      if (item) {
        const person = await ensurePerson(env, SYSTEM_OWNER, item, fallback.get(item.id) ?? null, left > 0);
        if (person?.created) left--;
        try {
          image = ((JSON.parse(person?.entity.body ?? "{}") as { image?: unknown }).image as string | undefined) ?? null;
        } catch {
          image = null;
        }
        image ??= fallback.get(item.id) ?? null;
      }
      out.push({ role: d.role, ...(d.characterName ? { characterName: d.characterName } : {}), person: { name: d.name, sameAs: d.item ? `wikidata:${d.item}` : null, image }, ...(d.uncredited ? { uncredited: true } : {}), order, source: d.source });
    }
    return out;
  });
  return got ?? [];
}
