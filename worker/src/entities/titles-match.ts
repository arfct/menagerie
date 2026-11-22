// The title check on a join Wikidata can't make (plans/68, decision 11). A
// link that joins a thing on a source's own id (a place's google-place:, a
// person's imdb:nm…) joins only when its page's title names the thing, with
// small errors allowed, because nothing outside the two pages confirms the id.
// Pure: no I/O, so it is tested on its own (tests/titlesMatch.test.ts).

/**
 * A name as the check compares it: Unicode NFKD with diacritics dropped,
 * lowercase, "&" read as "and", apostrophes and punctuation removed,
 * whitespace collapsed, a leading "the", "a", or "an" dropped, and a
 * trailing year in brackets dropped.
 */
export function normalizeTitle(s: string): string {
  let t = s.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase();
  // A trailing year in brackets goes before the brackets themselves would be read as punctuation.
  t = t.replace(/\s*[([{]\s*\d{4}\s*[)\]}]\s*$/u, "");
  t = t.replace(/&/g, " and ");
  // Apostrophes join a word (that's, thats); other punctuation separates words.
  t = t.replace(/['\u2018\u2019\u02bc`´]/gu, "");
  t = t.replace(/[^\p{L}\p{N}\s]+/gu, " ");
  t = t.replace(/\s+/g, " ").trim();
  t = t.replace(/^(?:the|a|an) (?=\S)/, "");
  return t;
}

/** Damerau-Levenshtein distance (optimal string alignment): insertions, deletions, substitutions, and swaps of neighbours. */
export function editDistance(a: string, b: string): number {
  const A = [...a];
  const B = [...b];
  const d: number[][] = Array.from({ length: A.length + 1 }, (_, i) => Array.from({ length: B.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= A.length; i++) {
    for (let j = 1; j <= B.length; j++) {
      const cost = A[i - 1] === B[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
    }
  }
  return d[A.length]![B.length]!;
}

/** Whether `inner`'s words appear as one unbroken run of `outer`'s words. */
function wordRun(inner: string, outer: string): boolean {
  return ` ${outer} `.includes(` ${inner} `);
}

/**
 * Whether a link's title names the thing called `name`. Short names (one
 * word, or under 5 characters, normalized) match only when equal, so a cafe
 * called "Mud" doesn't match "Mud Bay". Otherwise they match when one is a
 * whole run of words in the other ("Watch That's Dancing!"), or within a
 * Damerau-Levenshtein distance of 1 per 8 characters of the shorter, at
 * least 1 ("That's Dancin!").
 */
export function titlesMatch(name: string, linkTitle: string): boolean {
  const a = normalizeTitle(name);
  const b = normalizeTitle(linkTitle);
  if (!a || !b) return false;
  if (a === b) return true;
  const short = (t: string) => !t.includes(" ") || t.length < 5;
  if (short(a) || short(b)) return false;
  if (wordRun(a, b) || wordRun(b, a)) return true;
  const shorter = Math.min([...a].length, [...b].length);
  return editDistance(a, b) <= Math.max(1, Math.floor(shorter / 8));
}

/** A page's title after its source's pattern (plans/68: `link_source.title_pattern`, with a `title` group); the title as it is when the pattern doesn't match. */
export function titleByPattern(title: string | null | undefined, pattern: string | null | undefined): string | null {
  const t = title?.trim();
  if (!t) return null;
  if (!pattern) return t;
  try {
    const got = new RegExp(pattern).exec(t)?.groups?.title?.trim();
    return got || t;
  } catch {
    return t;
  }
}
