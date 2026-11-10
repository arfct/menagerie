// The Cast section of an English Wikipedia film article, as rows (plans/58,
// decision 4). Articles list the cast as `* [[Actor]] as Character`, in
// credit order, with descriptions, glosses, references, and sometimes prose
// after the character's name. This module keeps the actor, the article it
// links, and the character's name, and drops the rest. Pure: no fetches.

export interface CastRow {
  /** The actor's name as the article shows it. */
  name: string;
  /** The article the name links to, when it is a link: how the row finds its Wikidata item. */
  link: string | null;
  /** The character's name; empty when the line names none. */
  character: string;
  /** Listed under a heading or a line that calls the parts uncredited. */
  uncredited: boolean;
}

/** Titles and abbreviations a full stop follows inside a name ("Mr. Henry Kentley", "Lt. Thomas Doyle"). */
const ABBREVIATIONS = new Set(["mr", "mrs", "ms", "dr", "st", "jr", "sr", "lt", "col", "capt", "cpt", "sgt", "gen", "prof", "rev", "mt", "no", "det", "insp", "supt", "cpl", "pvt", "maj", "adm", "hon", "fr", "messrs", "mme", "mlle", "sen", "gov", "pres", "vs"]);

/** Removes templates (`{{…}}`), innermost first so nested ones go too. */
function stripTemplates(s: string): string {
  let prev: string;
  do {
    prev = s;
    s = s.replace(/\{\{[^{}]*\}\}/g, "");
  } while (s !== prev);
  return s;
}

/** A wikilink's shown text: `[[A|B]]` is B, `[[A]]` is A. */
function linkText(s: string): string {
  return s.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, "$2").replace(/\[\[([^\]]*)\]\]/g, "$1");
}

/** Removes bracketed glosses: `(Cantonese for "grandfather")`, `(voice cameo)`, an empty `()` a template left. */
function stripParens(s: string): string {
  let prev: string;
  do {
    prev = s;
    s = s.replace(/\s*\([^()]*\)/g, "");
  } while (s !== prev);
  return s;
}

/** Where a top-level " as " splits the actor from the role, outside brackets ("[[S. Z. Sakall]] (credited as S. K. Sakall) as Carl"). */
function splitAs(line: string): [string, string] | null {
  let depth = 0;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth = Math.max(0, depth - 1);
    else if (depth === 0 && line.startsWith(" as ", i)) return [line.slice(0, i), line.slice(i + 4)];
  }
  return null;
}

/**
 * The character's name out of the role text: cut at the first comma, en
 * dash, em dash, semicolon, or colon set off by spaces (a description
 * follows), and at a full stop that
 * ends a sentence (prose follows, as in Casablanca's "Ilsa Lund. Bergman's
 * official website…"), but never at one after an initial or a title
 * ("L. B. \"Jeff\" Jefferies", "Mr. Henry Kentley").
 */
export function characterName(role: string): string {
  let s = stripParens(linkText(role)).replace(/'''?/g, "").replace(/\s+/g, " ").trim();
  s = s.replace(/^the voice of /i, "");
  const cut = /, | \u2013 | \u2014 |; |: /.exec(s);
  if (cut) s = s.slice(0, cut.index);
  const stop = /\.\s+/g;
  for (let m = stop.exec(s); m; m = stop.exec(s)) {
    const word = /([\p{L}]+)$/u.exec(s.slice(0, m.index))?.[1] ?? "";
    if (word.length >= 2 && !ABBREVIATIONS.has(word.toLowerCase())) {
      s = s.slice(0, m.index);
      break;
    }
  }
  return s.replace(/[.,;:\s]+$/, "").trim();
}

/** The actors before " as ": each link's text and target, or the plain names joined by "and". */
function actorsOf(part: string): { name: string; link: string | null }[] {
  const links = [...part.matchAll(/\[\[([^\]|#]*)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g)];
  if (links.length) return links.map((m) => ({ name: (m[2] ?? m[1]!).trim(), link: m[1]!.trim() }));
  return stripParens(part)
    .split(/,\s*(?:and\s+)?|\s+and\s+|\s*&\s*/)
    .map((n) => n.trim())
    .filter(Boolean)
    .map((name) => ({ name, link: null }));
}

/**
 * The cast rows of a Cast section's wikitext, in the article's order. A line
 * naming two actors in one part ("[[Sara Berner]] and [[Frank Cady]] as the
 * couple…") gives a row each. Lines with no " as " (a cameo told in prose)
 * are left out.
 */
export function parseCast(wikitext: string): CastRow[] {
  const text = wikitext
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<ref[^>]*\/>/gi, "")
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, "");
  const rows: CastRow[] = [];
  let uncredited = false;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (/^=+[^=].*=+$/.test(line)) {
      uncredited = /uncredited/i.test(line);
      continue;
    }
    if (!line.startsWith("*")) {
      // A lead-in such as "Notable uncredited actors are:" says what the list under it is.
      if (line && !line.startsWith("{{") && !line.startsWith("}}") && !line.startsWith("|")) uncredited = /uncredited/i.test(line);
      continue;
    }
    const body = stripTemplates(line.replace(/^\*+\s*/, "")).replace(/<[^>]+>/g, "").trim();
    const split = splitAs(body);
    if (!split) continue;
    const [who, role] = split;
    const character = characterName(role);
    const glossUncredited = /\(uncredited\)/i.test(body);
    for (const a of actorsOf(who)) rows.push({ name: linkText(a.name), link: a.link, character, uncredited: uncredited || glossUncredited });
  }
  return rows;
}

/** The index of the Cast section among an article's sections, as MediaWiki's `prop=sections` lists them. */
export function castSection(sections: { line: string; index: string; toclevel?: number }[]): string | null {
  const s = sections.find((x) => /^(cast|cast and characters|voice cast|main cast)\b/i.test(x.line.replace(/<[^>]+>/g, "").trim()));
  return s?.index ?? null;
}
