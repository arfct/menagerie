// Recipes: schema.org Recipe JSON-LD as a page to cook from (plans/27).
// Ported from itty-bitty's docs/render/recipe.js (arfct/itty-bitty, MIT,
// © 2018 Nicholas Jitkoff): the fraction and duration formatting, the
// ingredient-to-step term matching with its skip list and emoji, the
// steps split into sentences, the ticking, and the timers in steps. Dropped from there:
// the share link, QR code, watch layout, wake lock, and sounds. Modes: one
// (the full page), preview (image or title tile), many (a grid of cards).
import { el, isDark, safeHref, safeSrc } from "./el.js";
import { defineRenderer } from "./harness.js";
import { cover } from "./picture.js";

const CSS = `
/* The page to cook from follows itty.bitty's recipe (docs/render/recipe.css): plain lists with no rules
   between lines, quantities and step numbers in the accent colour, ingredient words in bold, timers as bold text. */
.r-recipe { --accent: #d42a20; --highlight: #fac22b; --hover: rgba(16,12,12,0.07); --muted: rgba(16,12,12,0.54); font-size: 16px; line-height: 1.35; color: inherit; }
.r-recipe.dark { --accent: rgb(255,159,159); --highlight: rgba(234,160,0,0.71); --hover: rgba(255,255,255,0.14); --muted: rgba(255,255,255,0.54); }
.r-recipe .hero { height: 160px; }
.r-recipe.full .hero { height: 40vh; min-height: 200px; max-height: 420px; }
.r-recipe .content { padding: 16px 20px 24px; max-width: 50em; margin: 0 auto; box-sizing: border-box; }
.r-recipe.inline .content { padding: 12px 16px 16px; max-width: none; margin: 0; }
.r-recipe h1 { font-size: 2em; font-weight: 500; line-height: 1.25; margin: 0; }
.r-recipe .meta { display: flex; flex-wrap: wrap; gap: 0.5em 1em; margin: 0.7em 0 1em; font-size: 0.88em; font-weight: 500; text-transform: uppercase; }
.r-recipe .meta span { display: inline-flex; align-items: center; gap: 4px; }
.r-recipe .meta svg { width: 16px; height: 16px; fill: currentColor; opacity: 0.6; }
.r-recipe .meta a { color: var(--muted); text-decoration: none; }
.r-recipe .meta a:hover { color: var(--accent); }
.r-recipe .description { margin: 0 0 1.5em; white-space: pre-wrap; }
.r-recipe .author { color: var(--muted); }
.r-recipe .columns { display: flex; gap: 3em; align-items: flex-start; }
.r-recipe h2 { display: block; margin: 0 0 1em; font-size: 0.88em; font-weight: 600; text-transform: uppercase; color: var(--accent); }
.r-recipe section.ingredients { flex: 0 1 35%; max-width: 16em; display: grid; grid-template-columns: auto 1fr; column-gap: 0.5em; row-gap: 0.2em; align-content: start; }
.r-recipe section.ingredients h2 { grid-column: 1 / -1; }
.r-recipe section.steps { flex: 1 1 65%; }
.r-recipe .ingredient { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; padding: 0.33em 0.5em; margin-left: -0.5em; border-radius: 2px; line-height: 1.2; cursor: pointer; }
.r-recipe .quantity { text-align: right; white-space: nowrap; color: var(--accent); }
.r-recipe .ingredient:hover, .r-recipe .step:hover { background: var(--hover); }
.r-recipe .ingredient.done, .r-recipe .step.done > .text { color: var(--muted); text-decoration: line-through 0.5px; }
.r-recipe ol.steps { list-style: none; margin: 0; padding: 0; }
.r-recipe .step { display: grid; grid-template-columns: 1.5em 1fr; gap: 0.5em; padding: 0.33em 0.5em; margin: 0 0 0.67em -0.5em; border-radius: 2px; cursor: pointer; }
.r-recipe .step .n { font-weight: 600; color: var(--accent); text-align: right; font-variant-numeric: tabular-nums; user-select: none; }
.r-recipe .step.done .n { color: var(--muted); }
/* Split, each sentence of a step is its own line to tick, reaching left under the number so its tint covers both. */
.r-recipe .split .step { cursor: default; }
.r-recipe .split .step:hover { background: none; }
.r-recipe .split .sentence { display: block; position: relative; margin: -0.33em -0.5em 0.33em -2.5em; padding: 0.33em 0.5em 0.33em 2.5em; border-radius: 2px; cursor: pointer; }
.r-recipe .split .sentence:last-child { margin-bottom: -0.33em; }
.r-recipe .split .sentence:hover { background: var(--hover); }
.r-recipe .split .sentence + .sentence::before { content: "·"; position: absolute; left: 0.5em; width: 1.5em; text-align: right; font-weight: 600; color: var(--muted); }
.r-recipe .split .sentence.done { color: var(--muted); text-decoration: line-through 0.5px; }
.r-recipe section.steps h2 { display: flex; align-items: center; gap: 0.5em; }
.r-recipe .split-toggle { display: inline-grid; place-items: center; width: 28px; height: 28px; margin: -8px 0; padding: 0; border: 0; border-radius: 50%; background: none; color: var(--muted); cursor: pointer; }
.r-recipe .split-toggle[aria-pressed="true"] { color: var(--accent); }
.r-recipe .split-toggle:hover { background: var(--hover); }
.r-recipe .split-toggle svg { width: 16px; height: 16px; fill: currentColor; }
.r-recipe h3 { font-size: 1em; font-weight: 500; margin: 1em 0 0.5em; }
.r-recipe .term { font-weight: 700; cursor: pointer; }
.r-recipe .ingredient .term { font-weight: 800; }
.r-recipe .term:hover { text-decoration: underline dotted 1px; }
.r-recipe .term.hot, .r-recipe .ingredient.hot { background: var(--highlight); border-radius: 2px; }
.r-recipe .timer { display: inline-flex; align-items: baseline; gap: 2px; padding: 0 0.1em; margin: 0 -0.1em; border-radius: 2px; font-weight: 700; white-space: nowrap; cursor: pointer; }
.r-recipe .timer svg { width: 1em; height: 1em; align-self: center; fill: currentColor; }
.r-recipe .timer:hover, .r-recipe .timer.active { background: #0e638e; color: white; }
.r-recipe .timer.over { background: #dd2800; color: white; animation: r-recipe-flash 1s infinite alternate; }
@keyframes r-recipe-flash { to { opacity: 0.6; } }
.r-recipe .timer .left:not(:empty)::after { content: " ·"; }
.r-recipe.readonly .ingredient, .r-recipe.readonly .step, .r-recipe.readonly .sentence { cursor: default; }
.r-recipe.readonly .ingredient:hover, .r-recipe.readonly .step:hover, .r-recipe.readonly .sentence:hover { background: none; }
@media (max-width: 640px) {
  .r-recipe .columns { flex-direction: column; gap: 1em; }
  .r-recipe section.ingredients { max-width: none; width: 100%; }
}
@media print { .r-recipe .hero, .r-recipe .timer svg, .r-recipe .split-toggle { display: none; } .r-recipe .columns { gap: 2em; } .r-recipe .ingredient:hover, .r-recipe .step:hover, .r-recipe .split .sentence:hover { background: none; } }

.r-recipe.preview { height: 100%; display: grid; grid-template-rows: 1fr; }
.r-recipe.preview .cover { height: 100%; }
.r-recipe.preview .tile { display: grid; place-items: center; height: 100%; padding: 10px; box-sizing: border-box; text-align: center; }
.r-recipe.preview .tile .emoji { font-size: 32px; line-height: 1; }
.r-recipe.preview .tile .name { font-size: 12px; font-weight: 600; margin-top: 6px; }
.r-recipe.preview .tile .line { font-size: 10px; opacity: 0.7; margin-top: 2px; }

.r-recipe.many { display: grid; gap: 16px; padding: 16px; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
.r-recipe.many .card { display: grid; grid-template-rows: 140px 1fr; border-radius: 12px; overflow: hidden; background: rgba(127,127,127,0.08); cursor: pointer; border: 2px solid transparent; }
.r-recipe.many .card.focus { border-color: var(--md-primary, #1f5a3f); }
.r-recipe.many .card .cover, .r-recipe.many .card .tile { height: 140px; display: grid; place-items: center; font-size: 36px; background-color: rgba(127,127,127,0.15); }
.r-recipe .hero, .r-recipe .cover { overflow: hidden; background: var(--placeholder, none) center / cover var(--placeholder-color, rgba(127,127,127,0.15)); }
.r-recipe .hero img, .r-recipe .cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.r-recipe.many .card .body { padding: 10px 12px; }
.r-recipe.many .card .name { font-weight: 600; }
.r-recipe.many .card .line { font-size: 0.85em; opacity: 0.7; }
.r-recipe.many .more { grid-column: 1 / -1; justify-self: center; padding: 8px 20px; border-radius: 9999px; border: 0; background: rgba(127,127,127,0.15); font: inherit; cursor: pointer; }
`;

// --- Pure parts: no DOM. Exported for the tests. ---

const FRACTIONS = { "1/4": "¼", "1/2": "½", "3/4": "¾", "1/3": "⅓", "2/3": "⅔", "1/5": "⅕", "2/5": "⅖", "3/5": "⅗", "4/5": "⅘", "1/6": "⅙", "5/6": "⅚", "1/8": "⅛", "3/8": "⅜", "5/8": "⅝", "7/8": "⅞", "0.25": "¼", "0.5": "½", "0.75": "¾" };

/** "1 1/2 cups" to "1 ½ cups"; a lone "0.5" to "½". */
export function fractions(s) {
  return String(s ?? "").replace(/\d\/\d|0\.(?:25|5|75)\b/g, (m) => FRACTIONS[m] ?? m);
}

/** An ISO 8601 duration as "15 min", "1 h 30 min", "2 h"; anything else as it came. */
export function duration(iso) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(String(iso ?? "").trim());
  if (!m) return String(iso ?? "");
  let h = Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0);
  let min = Number(m[3] ?? 0);
  if (min >= 60) { h += Math.floor(min / 60); min %= 60; }
  const parts = [];
  if (h) parts.push(`${h} h`);
  if (min) parts.push(`${min} min`);
  if (!parts.length && m[4]) parts.push(`${m[4]} s`);
  return parts.join(" ");
}

/** The string in a schema.org value that may be a string, an array, or an object with a name or @value. */
export function text(v) {
  if (Array.isArray(v)) v = v[v.length - 1];
  if (v && typeof v === "object") v = v.text ?? v.name ?? v["@value"] ?? "";
  return v == null ? "" : String(v).replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").trim();
}

/** "1 ½ cups flour" to { quantity: "1 ½", name: "cups flour" }; no leading number, quantity is "". */
export function splitIngredient(s) {
  const m = /^(?:a |an )?([-/0-9.¼-¾⅓-⅞ ]*[0-9¼-¾⅓-⅞][-/0-9.¼-¾⅓-⅞ ]*)\s+(.*)$/i.exec(fractions(text(s)));
  if (m) return { quantity: m[1].trim(), name: m[2].trim() };
  return { quantity: "", name: fractions(text(s)) };
}

// Words in an ingredient line that aren't the ingredient: units, states, directions.
const SKIP = new Set("extra optional separate freshly use dry but broken pieces tbsp tsp peeled then can oz fresh out not sprig sprigs room temperature still see notes with beat together crust very cold hot top warm one note teaspoon teaspoons tablespoon tablespoons cup cups taste more melted into wide pound pounds gram grams you ounce ounces thinly sliced pan cube cubes finely ground garnish about cut and smashed each the medium large small for chopped minced grated box softened directed shredded cooked from frozen thawed plus divided such other half whole".split(" "));

/** The words that name ingredients and also appear in the steps: what to link between the two lists. */
export function terms(ingredients, steps) {
  const words = (list) => new Set(Array.from(list.join("\n").toLowerCase().matchAll(/\p{L}[\p{L}\p{M}-]{2,}/gu), (m) => m[0]));
  const inSteps = words(steps);
  return [...words(ingredients)].filter((w) => !SKIP.has(w) && inSteps.has(w));
}

/** The steps as a flat list of { text } and { heading } from the ways JSON-LD writes them: strings, HowToStep, HowToSection, nested arrays, or one string with sentences. */
export function flattenSteps(v) {
  const out = [];
  const walk = (x) => {
    if (x == null) return;
    if (Array.isArray(x)) return x.forEach(walk);
    if (typeof x === "object" && Array.isArray(x.itemListElement)) {
      if (x.name) out.push({ heading: text(x.name) });
      return walk(x.itemListElement);
    }
    const t = text(x);
    if (!t) return;
    for (const line of t.split(/\n+/)) {
      const s = line.trim();
      if (!s) continue;
      if (/^=\s/.test(s)) out.push({ heading: s.slice(2) });
      else if (/:$/.test(s) && s.length < 60) out.push({ heading: s.replace(/:$/, "") });
      else out.push({ text: s });
    }
  };
  walk(v);
  // One long paragraph of instructions: split it on sentences, keeping abbreviations and parentheticals.
  if (out.length === 1 && out[0].text && out[0].text.length > 200) return sentences(out[0].text).map((t) => ({ text: t }));
  return out;
}

const ABBREV = /\b(?:tsp|tbsp|oz|lb|lbs|approx|min|hr|vs|e\.g|i\.e)\.$/i;
/**
 * A paragraph as sentences. "1 tbsp. of", "a 9 in. pan" and the "1." of a numbered step don't end one;
 * a parenthetical stays with the sentence before it, and ends it when it closes on its own full stop.
 */
export function sentences(t) {
  const out = [];
  let start = 0;
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    const stop = c === ")" ? /[.!?]/.test(t[i - 1] ?? "") : /[.!?]/.test(c);
    if (!stop || depth > 0 || t[i + 1] !== " ") continue;
    const s = t.slice(start, i + 1).trim();
    if (/^ +[(\p{Ll}]/u.test(t.slice(i + 1)) || ABBREV.test(s) || !/\p{L}/u.test(s)) continue;
    out.push(s);
    start = i + 1;
  }
  const last = t.slice(start).trim();
  if (last) out.push(last);
  return out;
}

/** A step's text as pieces: plain strings, { term } for a linked ingredient word, { timer, minutes, label } for a time. */
export function pieces(s, termList) {
  const t = fractions(s);
  const alts = termList.map((w) => w.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&"));
  const time = "\\d+(?:\\s*(?:to|-|–)\\s*\\d+)?\\s*(?:hours?|hrs?)(?:\\s*(?:and\\s*)?\\d+\\s*(?:minutes?|mins?))?\\b|\\d+(?:\\s*(?:to|-|–)\\s*\\d+)?\\s*(?:minutes?|mins?)\\b";
  const re = new RegExp(`(${time})${alts.length ? `|\\b(${alts.join("|")})\\b` : ""}`, "gi");
  const out = [];
  let last = 0;
  for (const m of t.matchAll(re)) {
    if (m.index > last) out.push(t.slice(last, m.index));
    if (m[1]) out.push({ timer: true, minutes: minutesOf(m[1]), label: m[1] });
    else out.push({ term: m[2].toLowerCase(), label: m[2] });
    last = m.index + m[0].length;
  }
  if (last < t.length) out.push(t.slice(last));
  return out;
}

/** "2 to 3 minutes" is 3; "1 hour 30 minutes" is 90; a range takes its longer end. */
export function minutesOf(label) {
  let total = 0;
  for (const m of label.matchAll(/(\d+)(?:\s*(?:to|-|–)\s*(\d+))?\s*(hours?|hrs?|minutes?|mins?)/gi)) {
    const n = Number(m[2] ?? m[1]);
    total += /^h/i.test(m[3]) ? n * 60 : n;
  }
  return total;
}

const EMOJI = [["chicken", "🍗"], ["turkey", "🍗"], ["duck", "🍗"], ["beef", "🥩"], ["steak", "🥩"], ["pork", "🥓"], ["bacon", "🥓"], ["shrimp", "🍤"], ["fish", "🐟"], ["salmon", "🐟"], ["egg", "🥚"], ["pancake", "🥞"], ["waffle", "🧇"], ["bread", "🍞"], ["toast", "🍞"], ["pizza", "🍕"], ["burger", "🍔"], ["taco", "🌮"], ["burrito", "🌯"], ["sandwich", "🥪"], ["salad", "🥗"], ["soup", "🍲"], ["stew", "🍲"], ["curry", "🍛"], ["rice", "🍚"], ["noodle", "🍜"], ["ramen", "🍜"], ["pasta", "🍝"], ["spaghetti", "🍝"], ["dumpling", "🥟"], ["sushi", "🍣"], ["cookie", "🍪"], ["cake", "🍰"], ["pie", "🥧"], ["donut", "🍩"], ["doughnut", "🍩"], ["chocolate", "🍫"], ["ice cream", "🍦"], ["coffee", "☕"], ["tea", "🍵"], ["cocktail", "🍸"], ["lemon", "🍋"], ["apple", "🍎"], ["banana", "🍌"], ["strawberr", "🍓"], ["blueberr", "🫐"], ["avocado", "🥑"], ["tomato", "🍅"], ["potato", "🥔"], ["corn", "🌽"], ["pepper", "🌶️"], ["garlic", "🧄"], ["onion", "🧅"], ["mushroom", "🍄"], ["cheese", "🧀"], ["butter", "🧈"]];
/** An emoji for a recipe's name, or the fork and knife. */
export function emoji(name) {
  const n = String(name ?? "").toLowerCase();
  return EMOJI.find(([k]) => n.includes(k))?.[1] ?? "🍴";
}

/** The Recipe in a body that may be the recipe, an array, or a page's @graph. */
export function parse(body) {
  let d;
  try { d = JSON.parse(body); } catch { return null; }
  const isRecipe = (x) => x && typeof x === "object" && (x["@type"] === "Recipe" || (Array.isArray(x["@type"]) && x["@type"].includes("Recipe")));
  if (isRecipe(d)) return d;
  const list = Array.isArray(d) ? d : Array.isArray(d?.["@graph"]) ? d["@graph"] : [];
  return list.find(isRecipe) ?? (d && typeof d === "object" && (d.recipeIngredient || d.recipeInstructions) ? d : null);
}

/** Yield as "4 servings": a bare number gets the word. */
export function yieldOf(r) {
  const y = text(r.recipeYield);
  return /\d$/.test(y) ? `${y} servings` : y;
}

const imageOf = (r) => safeSrc(Array.isArray(r.image) ? r.image[0]?.url ?? r.image[0] : r.image?.url ?? r.image);
/** The product's sized copy of the picture first, with its ThumbHash (plans/29), else the image the body names. */
export const pictureOf = (r, kept) => (kept?.url ? { src: kept.url, hash: kept.hash ?? null } : imageOf(r) ? { src: imageOf(r), hash: null } : null);
const timeOf = (r) => duration(r.totalTime) || [r.prepTime && `${duration(r.prepTime)} prep`, r.cookTime && `${duration(r.cookTime)} cook`].filter(Boolean).join(", ");

// --- Drawing ---

const svg = (d, box = "0 0 24 24") => {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", box);
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", d);
  s.appendChild(p);
  return s;
};
const ICON = {
  servings: "M11.333 14.667V9.334h-2V4.667c0-.922.325-1.708.976-2.358a3.211 3.211 0 0 1 2.357-.976v13.334h-1.333Zm-6.667 0v-6.1a2.747 2.747 0 0 1-1.424-.934A2.495 2.495 0 0 1 2.667 6V1.333H4V6h.667V1.333H6V6h.667V1.333H8V6c0 .622-.192 1.167-.575 1.633A2.747 2.747 0 0 1 6 8.567v6.1H4.667Z",
  timer: "M6 2V.667h4V2H6Zm1.333 7.333h1.334v-4H7.333v4ZM8 14.666a5.769 5.769 0 0 1-2.325-.474A6.134 6.134 0 0 1 3.767 12.9a6.133 6.133 0 0 1-1.292-1.908A5.77 5.77 0 0 1 2 8.666c0-.822.158-1.597.475-2.325a6.135 6.135 0 0 1 1.292-1.908 6.125 6.125 0 0 1 1.908-1.291A5.763 5.763 0 0 1 8 2.667c.689 0 1.35.11 1.983.333a6.482 6.482 0 0 1 1.784.966l.933-.933.933.933-.933.934c.422.555.744 1.15.967 1.783.222.633.333 1.295.333 1.983 0 .823-.158 1.598-.475 2.326a6.133 6.133 0 0 1-1.292 1.908 6.133 6.133 0 0 1-1.908 1.292A5.769 5.769 0 0 1 8 14.666Zm0-1.333c1.289 0 2.389-.455 3.3-1.367.911-.91 1.367-2.01 1.367-3.3 0-1.288-.456-2.388-1.367-3.3C10.389 4.457 9.289 4 8 4c-1.289 0-2.389.455-3.3 1.367-.911.91-1.367 2.01-1.367 3.3 0 1.288.456 2.388 1.367 3.3.911.91 2.011 1.366 3.3 1.366Z",
  info: "M7.333 11.334h1.334v-4H7.334v4ZM8 6a.646.646 0 0 0 .476-.192.645.645 0 0 0 .19-.474.647.647 0 0 0-.19-.476A.647.647 0 0 0 8 4.667a.645.645 0 0 0-.474.191.646.646 0 0 0-.192.476c0 .188.064.347.192.474A.643.643 0 0 0 8 6Zm0 8.667a6.489 6.489 0 0 1-2.6-.525 6.728 6.728 0 0 1-2.117-1.425A6.728 6.728 0 0 1 1.86 10.6 6.489 6.489 0 0 1 1.333 8c0-.922.176-1.789.526-2.6a6.728 6.728 0 0 1 1.425-2.117A6.73 6.73 0 0 1 5.4 1.858 6.495 6.495 0 0 1 8 1.333c.922 0 1.789.175 2.6.525.811.35 1.517.825 2.117 1.425.6.6 1.075 1.306 1.425 2.117.35.811.525 1.678.525 2.6 0 .922-.175 1.789-.525 2.6a6.728 6.728 0 0 1-1.425 2.117c-.6.6-1.306 1.075-2.117 1.425a6.489 6.489 0 0 1-2.6.525Zm0-1.333c1.49 0 2.75-.517 3.784-1.55 1.033-1.034 1.55-2.295 1.55-3.784 0-1.489-.517-2.75-1.55-3.783C10.75 3.184 9.489 2.667 8 2.667c-1.489 0-2.75.517-3.783 1.55S2.667 6.51 2.667 8c0 1.49.517 2.75 1.55 3.784C5.25 12.816 6.51 13.334 8 13.334Z",
};
// itty-bitty's checklist icon, for the toggle.
const CHECKLIST = "M3.7 12.667 1.333 10.3l.934-.933 1.416 1.416L6.517 7.95l.933.95-3.75 3.767Zm0-5.334L1.333 4.967l.934-.934L3.683 5.45l2.834-2.833.933.95L3.7 7.333Zm4.967 4V10h6v1.333h-6Zm0-5.333V4.667h6V6h-6Z";
const icon = (name) => svg(ICON[name], "0 0 16 16");

const line = (r) => [yieldOf(r), timeOf(r)].filter(Boolean).join(" · ");

function previewView(r, p) {
  const pic = pictureOf(r, p.preview);
  if (pic) return el("div.r-recipe.preview", cover("div.cover", pic.src, pic.hash));
  return el("div.r-recipe.preview", el("div.tile", [el("div.emoji", emoji(r.name)), el("div.name", text(r.name) || p.title || "Recipe"), line(r) ? el("div.line", line(r)) : null]));
}

function manyView(p, port, state) {
  const cards = (p.items ?? []).map((it) => {
    const r = parse(it.body) ?? {};
    const pic = pictureOf(r, it.preview);
    const name = text(r.name) || it.title || "Recipe";
    return el("div.card", { "data-id": it.id, class: `card ${state.focused === it.id ? "focus" : ""}`, onclick: () => port.post({ select: it.id }) }, [
      pic ? cover("div.cover", pic.src, pic.hash) : el("div.tile", emoji(name)),
      el("div.body", [el("div.name", name), line(r) ? el("div.line", line(r)) : null]),
    ]);
  });
  return el("div.r-recipe.many", [...cards, p.next ? el("button.more", { type: "button", onclick: () => port.post({ more: true }) }, "More") : null]);
}

/** Per-reader state while cooking: ticked ingredients and steps, kept for the tab so a reload mid-cook keeps them. */
function ticks(key) {
  let set;
  try { set = new Set(JSON.parse(sessionStorage.getItem(key) ?? "[]")); } catch { set = new Set(); }
  return {
    has: (id) => set.has(id),
    set(ids, on) {
      for (const id of ids) if (on) set.add(id); else set.delete(id);
      try { sessionStorage.setItem(key, JSON.stringify([...set])); } catch { /* private mode */ }
    },
  };
}

/** Whether steps are split into sentences: on unless this reader turned it off, for every recipe in this browser. */
const SPLIT_KEY = "recipe-split";
function splitChoice() {
  try { return localStorage.getItem(SPLIT_KEY) !== "off"; } catch { return true; }
}
function keepSplitChoice(on) {
  try { if (on) localStorage.removeItem(SPLIT_KEY); else localStorage.setItem(SPLIT_KEY, "off"); } catch { /* private mode */ }
}

function oneView(r, p, timers) {
  const readonly = Boolean(p.readonly);
  // Inline, the product's item view already shows the title and the picture; the recipe is the part under them.
  const inline = p.display === "inline";
  const done = ticks(`recipe-ticks:${p.title ?? text(r.name)}`);
  const ingredients = (Array.isArray(r.recipeIngredient) ? r.recipeIngredient : r.ingredients ?? []).map(text).filter(Boolean);
  const steps = flattenSteps(r.recipeInstructions);
  const linked = terms(ingredients, steps.map((s) => s.text ?? ""));
  const root = el("div.r-recipe", { class: `r-recipe one ${inline ? "inline" : "full"} ${readonly ? "readonly" : ""} ${isDark(p) ? "dark" : ""}` });

  const termEl = (piece) => el("span.term", { "data-term": piece.term }, piece.label);
  const timerEl = (piece) => {
    const left = el("span.left");
    const node = el("span.timer", { role: "button", tabindex: "0", title: `Start a ${piece.label} timer` }, [icon("timer"), left, el("span", piece.label)]);
    node.onclick = (e) => { e.stopPropagation(); timers.toggle(node, left, piece.minutes); };
    return node;
  };
  const withPieces = (s) => pieces(s, linked).map((x) => (typeof x === "string" ? x : x.timer ? timerEl(x) : termEl(x)));

  const ingredientNodes = ingredients.map((s, i) => {
    const { quantity, name } = splitIngredient(s);
    const id = `i${i}`;
    const node = el("div.ingredient", { class: `ingredient ${done.has(id) ? "done" : ""}`, "data-terms": terms([s], [s]).join(" ") }, [el("span.quantity", quantity), el("span.name", withPieces(name))]);
    if (!readonly) node.onclick = (e) => { if (e.target.closest(".term")) return; const on = !done.has(id); done.set([id], on); node.classList.toggle("done", on); };
    return node;
  });

  let n = 0;
  let split = splitChoice();
  let splits = false;
  const stepNodes = steps.map((s, i) => {
    if (s.heading) return el("h3", s.heading);
    n += 1;
    // Both forms are one drawing, so switching keeps running timers and ticks. A step is done when its sentences are.
    const lines = sentences(s.text).map((t, j) => ({ id: j ? `s${i}.${j}` : `s${i}`, node: el("span.sentence", withPieces(t)) }));
    if (lines.length > 1) splits = true;
    const node = el("li.step", [el("span.n", String(n)), el("span.text", lines.map((l, j) => [j ? " " : null, l.node]))]);
    const mark = () => {
      for (const l of lines) l.node.classList.toggle("done", done.has(l.id));
      node.classList.toggle("done", lines.every((l) => done.has(l.id)));
    };
    mark();
    if (!readonly) node.onclick = (e) => {
      if (e.target.closest(".term, .timer")) return;
      const hit = split ? lines.filter((l) => l.node.contains(e.target)) : lines;
      if (!hit.length) return;
      done.set(hit.map((l) => l.id), !hit.every((l) => done.has(l.id)));
      mark();
    };
    return node;
  });
  const list = el("ol.steps", { class: `steps ${split ? "split" : ""}` }, stepNodes);
  const toggle = splits ? el("button.split-toggle", { type: "button", title: "Split steps into sentences", "aria-label": "Split steps into sentences", "aria-pressed": String(split) }, svg(CHECKLIST, "0 0 16 16")) : null;
  if (toggle) toggle.onclick = () => {
    split = !split;
    keepSplitChoice(split);
    list.classList.toggle("split", split);
    toggle.setAttribute("aria-pressed", String(split));
  };

  const pic = pictureOf(r, p.preview);
  const url = safeHref(r.url ?? r.mainEntityOfPage?.["@id"] ?? r.mainEntityOfPage);
  const calories = r.nutrition?.calories ? text(r.nutrition.calories).replace(/\s*(k?cal(ories)?)$/i, " cal") : null;
  root.append(
    ...[
    inline || !pic ? null : cover("div.hero", pic.src, pic.hash),
    el("div.content", [
      inline ? null : el("h1", text(r.name) || p.title || "Recipe"),
      el("div.meta", [
        yieldOf(r) ? el("span", [icon("servings"), yieldOf(r)]) : null,
        timeOf(r) ? el("span", [icon("timer"), timeOf(r)]) : null,
        calories ? el("span", [icon("info"), calories]) : null,
        url ? el("a", { href: url, target: "_top", rel: "noopener" }, new URL(url).hostname.replace(/^www\./, "")) : null,
      ]),
      text(r.description) ? el("p.description", [text(r.description), text(r.author) ? el("span.author", ` — ${text(r.author)}`) : null]) : null,
      el("div.columns", [
        el("section.ingredients", [el("h2", "Ingredients"), ...ingredientNodes]),
        el("section.steps", [el("h2", ["Steps", toggle]), list]),
      ]),
    ]),
    ].filter(Boolean),
  );

  // Hovering a linked word lights it everywhere, and the ingredient line it names.
  const hot = (term, on) => {
    for (const t of root.querySelectorAll(`.term[data-term="${term}"]`)) t.classList.toggle("hot", on);
    for (const i of root.querySelectorAll(".ingredient")) if ((i.dataset.terms ?? "").split(" ").includes(term)) i.classList.toggle("hot", on);
  };
  root.addEventListener("mouseover", (e) => { const t = e.target.closest?.(".term"); if (t) hot(t.dataset.term, true); });
  root.addEventListener("mouseout", (e) => { const t = e.target.closest?.(".term"); if (t) hot(t.dataset.term, false); });
  root.addEventListener("click", (e) => {
    const t = e.target.closest?.(".term");
    if (!t) return;
    // Clicking a word in a step scrolls to its ingredient; in the ingredient list, to its first step.
    const inIngredients = Boolean(t.closest(".ingredients"));
    const target = inIngredients ? root.querySelector(`.steps .term[data-term="${t.dataset.term}"]`) : [...root.querySelectorAll(".ingredient")].find((i) => (i.dataset.terms ?? "").split(" ").includes(t.dataset.term));
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  return root;
}

/** Countdown timers in steps: click to start, click again to clear; flashes when over. */
function timerSet() {
  const running = new Map();
  return {
    toggle(node, left, minutes) {
      if (running.has(node)) {
        clearInterval(running.get(node));
        running.delete(node);
        node.classList.remove("active", "over");
        left.textContent = "";
        return;
      }
      const end = Date.now() + minutes * 60_000;
      const tick = () => {
        const s = Math.round((end - Date.now()) / 1000);
        const a = Math.abs(s);
        left.textContent = `${s < 0 ? "-" : ""}${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
        node.classList.toggle("over", s < 0);
      };
      node.classList.add("active");
      tick();
      running.set(node, setInterval(tick, 1000));
    },
    clear() {
      for (const id of running.values()) clearInterval(id);
      running.clear();
    },
  };
}

export default defineRenderer({
  style: ["recipe", CSS],
  one(host, p, port) {
    const r = parse(p.body ?? "");
    if (!r) return void host.replaceChildren(el("p.r-recipe", { class: "r-recipe empty" }, "Not a recipe."));
    const timers = timerSet();
    host.replaceChildren(oneView(r, p, timers));
    port.post({ awake: true });
    return () => timers.clear();
  },
  preview(host, p) {
    const r = parse(p.body ?? "");
    host.replaceChildren(r ? previewView(r, p) : el("p.r-recipe", { class: "r-recipe empty" }, "Not a recipe."));
  },
  many(host, p, port) {
    const state = { focused: null };
    host.replaceChildren(manyView(p, port, state));
    return {
      focus(id) {
        state.focused = id;
        for (const c of host.querySelectorAll(".card")) c.classList.toggle("focus", c.dataset.id === id);
        if (id) host.querySelector(`.card[data-id="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      },
    };
  },
});
