import { sha256Hex } from "../db/ids";
import { LD_JSON } from "../entities/types";
import { pageAliases, snapshotFromHtml, type PageSnapshot } from "../pages/snapshot";
import { findLdType, stripTags } from "./html";
import { canonicalUrl, type Candidate, type Hint, type Resolver } from "./types";

// Recipes by canonical URL plus a hash of the normalized ingredient list
// (plans/02, Resolvers). The page is fetched from the Worker and its JSON-LD
// Recipe taken as the body, so the same recipe re-hosted on two sites still
// shares the ingredients hash alias. Microdata and heuristics are not
// implemented; a page without JSON-LD yields no candidate.

const STOPWORDS = /\b(of|the|a|an|and|or|to|taste|for|fresh|freshly|finely|roughly|thinly|chopped|minced|sliced|diced|grated|peeled|softened|melted|room temperature|optional|plus more|divided)\b/g;
const UNITS = /\b(\d+([./]\d+)?|½|¼|¾|⅓|⅔|⅛)\s*(cups?|tbsps?|tablespoons?|tsps?|teaspoons?|oz|ounces?|lbs?|pounds?|g|grams?|kg|ml|l|liters?|litres?|cloves?|pinch(es)?|dash(es)?|cans?|sticks?|slices?|large|small|medium)?\b/gi;

/** Lowercased ingredient names with quantities, units, and parentheticals removed, sorted. */
export function normalizeIngredients(list: unknown): string[] {
  const arr = Array.isArray(list) ? list : typeof list === "string" ? [list] : [];
  return arr
    .map((x) => stripTags(typeof x === "string" ? x : String((x as { name?: string })?.name ?? "")))
    .map((s) => s.toLowerCase().replace(/\([^)]*\)/g, "").replace(UNITS, " ").replace(/[^a-z\s-]/g, " ").replace(STOPWORDS, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .sort();
}

export async function ingredientsHash(recipe: Record<string, unknown>): Promise<string | null> {
  const norm = normalizeIngredients(recipe.recipeIngredient);
  if (norm.length === 0) return null;
  return `ingredients:${(await sha256Hex(norm.join("\n"))).slice(0, 32)}`;
}

/** A step's words, from a string or a HowToStep. */
function stepText(s: unknown): string {
  if (typeof s === "string") return stripTags(s);
  const n = (s ?? {}) as { text?: unknown; name?: unknown };
  return stripTags(typeof n.text === "string" && n.text ? n.text : typeof n.name === "string" ? n.name : "");
}

/** Steps as plain strings; a section that has a name stays a HowToSection, so its heading is kept. */
function cleanSteps(list: unknown[]): unknown[] {
  return list.flatMap((s): unknown[] => {
    const n = (s ?? {}) as { "@type"?: string; name?: unknown; itemListElement?: unknown };
    if (n["@type"] !== "HowToSection" || !n.itemListElement) return [stepText(s)].filter(Boolean);
    const steps = (Array.isArray(n.itemListElement) ? n.itemListElement : [n.itemListElement]).map(stepText).filter(Boolean);
    const name = typeof n.name === "string" ? stripTags(n.name) : "";
    return name && steps.length > 0 ? [{ "@type": "HowToSection", name, itemListElement: steps }] : steps;
  });
}

export function cleanRecipe(r: Record<string, unknown>, pageUrl: string): Record<string, unknown> {
  const out: Record<string, unknown> = { "@context": "https://schema.org", ...r, "@type": "Recipe" };
  delete out.review;
  delete out.video;
  delete out.aggregateRating;
  delete out.comment;
  delete out.mainEntityOfPage;
  if (!out.url) out.url = pageUrl;
  if (Array.isArray(out.image)) out.image = out.image[0];
  if (out.image && typeof out.image === "object") out.image = (out.image as { url?: string }).url ?? undefined;
  if (Array.isArray(out.recipeInstructions)) out.recipeInstructions = cleanSteps(out.recipeInstructions);
  if (Array.isArray(out.recipeIngredient)) out.recipeIngredient = (out.recipeIngredient as unknown[]).map((i) => stripTags(String(i)));
  if (typeof out.name === "string") out.name = stripTags(out.name);
  if (typeof out.description === "string") out.description = stripTags(out.description);
  return out;
}

export async function recipeCandidateFromHtml(html: string, pageUrl: string): Promise<Candidate | null> {
  return recipeCandidateFromSnapshot(snapshotFromHtml(html, pageUrl));
}

export async function recipeCandidateFromSnapshot(snap: PageSnapshot): Promise<Candidate | null> {
  const recipes = findLdType(snap.jsonld, "Recipe");
  if (recipes.length === 0) return null;
  const canonical = snap.canonical_url;
  const recipe = cleanRecipe(recipes[0]!, canonical);
  recipe.url = canonical;
  const hash = await ingredientsHash(recipe);
  const aliases = [canonical, ...(hash ? [hash] : []), ...pageAliases(snap).filter((a) => a !== canonical)];
  const image = typeof recipe.image === "string" ? recipe.image : snap.images[0];
  const title = typeof recipe.name === "string" ? recipe.name : undefined;
  return {
    media_type: LD_JSON,
    subtype: "Recipe",
    title,
    subtitle: new URL(canonical).hostname,
    aliases,
    confidence: 0.95,
    entity_input: { media_type: LD_JSON, subtype: "Recipe", body: JSON.stringify(recipe), title, aliases, ...(image ? { image } : {}) },
  };
}

export const recipesResolver: Resolver = {
  key: "recipe",
  accepts(type, subtype, hint) {
    return type === LD_JSON && (subtype === "Recipe" || (!subtype && Boolean(hint.url))) && Boolean(hint.url || hint.body);
  },
  async resolve(ctx, hint: Hint) {
    if (hint.body) {
      try {
        const r = JSON.parse(hint.body) as Record<string, unknown>;
        if (r["@type"] === "Recipe") {
          const recipe = cleanRecipe(r, typeof r.url === "string" ? r.url : "");
          const aliases: string[] = [];
          const c = typeof recipe.url === "string" ? canonicalUrl(recipe.url) : null;
          if (c) aliases.push(c);
          const h = await ingredientsHash(recipe);
          if (h) aliases.push(h);
          const title = typeof recipe.name === "string" ? recipe.name : undefined;
          return [{ media_type: LD_JSON, subtype: "Recipe", title, aliases, confidence: 0.95, entity_input: { media_type: LD_JSON, subtype: "Recipe", body: JSON.stringify(recipe), title, aliases } }];
        }
      } catch {
        /* not JSON */
      }
    }
    const snap = await ctx.snapshot();
    if (!snap) return [];
    const c = await recipeCandidateFromSnapshot(snap);
    return c ? [c] : [];
  },
};
