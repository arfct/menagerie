// Dream Cast renderer (plans/59): a person's recasting of a work with a
// cast, stored as application/ld+json;DreamCast. One: the work's title, year
// and director with its poster under them at the left, then three aligned rows, one column per role in
// billing order, scrolling sideways together: the original actors'
// portraits, the character names, the recast actors' portraits. A kept role
// shows the original again in the bottom row, dimmed and labelled kept; a
// person with no portrait gets their initials on a tile of the same size.
// The heading spans the top; the poster sits under it at the left of the rows, with who made the Recast under the poster. Narrower than 600px, the roles run top
// to bottom, one per line: both portraits side by side, the character below.
// In a collection the host passes `params.parts` (plans/61): each recast
// role, a casting, gets a small heart under its portrait with its reactions;
// a tap posts `{ heart: { part, emoji } }`, a right click or a long press
// `{ heart: { part, pick } }` so the host opens its picker there. Readonly,
// the hearts show their counts and take no taps.
// Preview (the card): the same rows for the first four roles, no heading.
// Edit: a table of roles drafted from the work's credits (params.from, plans
// 58 decision 5) or from the body, with a field per role for the recast whose
// suggestions come from the host's Person lookup (plans/58, decision 6).
// toText is the plain-text export.
import { el, safeSrc } from "./el.js";
import { defineRenderer } from "./harness.js";
import { cover } from "./picture.js";
import { sizedImage } from "../../spec/catalog/index.js";
import { partsOf } from "@menagerie/spec/catalog/parts";

export const CONTEXT = "https://types.artifact.com/context.jsonld";
/** How many roles the card shows. */
export const PREVIEW_ROLES = 4;
/** A Dream Cast's castings, as the catalog names them (spec/catalog/types.json, DreamCast.parts). */
export const PARTS = { path: "roles", key: ["characterName", "actor"], needs: ["actor"] };
/** How long a press is before it opens the picker. */
const LONG_PRESS_MS = 450;
const HEART = "\u2665";

/** The catalog classes a Dream Cast is made from, searched by name in that order when the editor has no work. */
const WORK_CLASSES = ["Movie", "TVSeries"];
/** Pixels asked of a source that takes a size: about twice the 104px tile (plans/60), which Wikimedia rounds to its 250 step. */
export const PORTRAIT_WIDTH = 250;
/** The poster is drawn 168px wide; twice that, at Wikimedia's 330 step. */
export const POSTER_WIDTH = 336;

const CSS = `
.r-dream-cast { display: block; font-size: 15px; line-height: 1.4; color: inherit; --tile-w: 104px; --gap: 12px; }
.r-dream-cast .head { padding: 4px 0 14px; }
.r-dream-cast.full .head { padding: 16px 20px 14px; }
.r-dream-cast h1 { font-size: 1.5em; line-height: 1.2; margin: 0; }
.r-dream-cast h1 .year { font-weight: 400; opacity: 0.6; }
.r-dream-cast .by { margin: 4px 0 0; opacity: 0.75; }
/* The root is display: block (above) because the host page's .inline utility would make it inline, and an inline container has no width. */
.r-dream-cast.full, .r-dream-cast.inline { container-type: inline-size; }
.r-dream-cast .layout { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-areas: "head" "rows"; }
.r-dream-cast .layout.with-poster { grid-template-columns: var(--poster-w, 168px) minmax(0, 1fr); grid-template-rows: auto auto; grid-template-areas: "head head" "poster rows"; column-gap: 20px; }
.r-dream-cast .layout > .head { grid-area: head; min-width: 0; }
.r-dream-cast .layout > .poster, .r-dream-cast .layout > .poster-col { grid-area: poster; align-self: start; }
/* The poster and, under it, who made the Recast (plans/59), centred in the poster's width. */
.r-dream-cast .poster-col > .poster { margin: 0; }
.r-dream-cast.full .poster-col { margin: 0 0 16px 20px; }
.r-dream-cast .recast-by { margin: 10px 0 0; text-align: center; line-height: 1.3; overflow-wrap: anywhere; font-size: 14px; font-style: italic; }
.r-dream-cast .recast-by .label { opacity: 0.75; }
.r-dream-cast .recast-by .maker { font-weight: 600; }
/* Share, under the credit (or alone under the poster): the item's address through the share sheet, else copied. */
.r-dream-cast .poster-col { display: flex; flex-direction: column; align-items: stretch; }
.r-dream-cast .share { align-self: center; display: inline-flex; align-items: center; gap: 6px; min-height: 32px; margin-top: 8px; padding: 4px 14px; border: 0; border-radius: 9999px; background: rgba(127,127,127,0.14); color: inherit; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; touch-action: manipulation; }
.r-dream-cast .share:hover { background: rgba(127,127,127,0.22); }
.r-dream-cast .share svg { width: 16px; height: 16px; flex: none; }
.r-dream-cast .head .share { margin: 8px 0 0; }
.r-dream-cast .layout > .scroll { grid-area: rows; min-width: 0; }
.r-dream-cast .layout.with-poster > .head { padding-right: 0; }
.r-dream-cast .poster { position: relative; aspect-ratio: 2 / 3; border-radius: 10px; overflow: hidden; background: rgba(127,127,127,0.18); }
.r-dream-cast.full .poster { margin: 0 0 16px 20px; }
.r-dream-cast .poster img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.r-dream-cast .role { display: contents; }
.r-dream-cast .scroll { overflow-x: auto; overscroll-behavior-x: contain; padding-bottom: 8px; }
.r-dream-cast.full .scroll { padding: 0 20px 16px; }
.r-dream-cast .rows { display: grid; grid-template-rows: auto auto auto; grid-auto-flow: column; grid-auto-columns: var(--tile-w); column-gap: var(--gap); row-gap: 10px; width: max-content; }
.r-dream-cast .person { display: grid; gap: 6px; align-content: start; min-width: 0; }
.r-dream-cast .tile { position: relative; aspect-ratio: 4 / 5; border-radius: 10px; overflow: hidden; display: grid; place-items: center; background: var(--tint, rgba(127,127,127,0.18)); }
.r-dream-cast .tile img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 20%; display: block; }
.r-dream-cast .tile::before, .r-dream-cast .poster::before { content: ""; position: absolute; inset: 0; background: var(--placeholder, none) center / cover var(--placeholder-color, transparent); }
.r-dream-cast .person.kept .tile::before { opacity: 0.4; filter: grayscale(1); }
.r-dream-cast .hit { display: grid; gap: 6px; align-content: start; min-width: 0; color: inherit; text-decoration: none; }
.r-dream-cast a.hit:hover .name, .r-dream-cast a.hit:focus-visible .name { text-decoration: underline; }
.r-dream-cast .initials { font-weight: 600; font-size: 28px; letter-spacing: 0.02em; color: #fff; }
.r-dream-cast .name { font-size: 13px; font-weight: 600; line-height: 1.25; text-align: center; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.r-dream-cast .person.kept .tile { background: rgba(127,127,127,0.15); }
.r-dream-cast .person.kept .name { font-weight: 400; opacity: 0.6; }
.r-dream-cast .heart { justify-self: start; display: inline-flex; align-items: center; gap: 4px; min-height: 28px; margin-top: -2px; padding: 2px 8px 2px 6px; border: 0; border-radius: 9999px; background: rgba(127,127,127,0.14); color: inherit; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; -webkit-touch-callout: none; user-select: none; touch-action: manipulation; }
.r-dream-cast .heart:hover { background: rgba(127,127,127,0.24); }
.r-dream-cast .heart[aria-pressed="true"] { background: color-mix(in srgb, var(--accent, var(--md-primary, #c2185b)) 18%, transparent); }
.r-dream-cast .heart .glyph { font-size: 15px; line-height: 1; }
.r-dream-cast .heart .glyph.heart-mark { color: var(--accent, var(--md-primary, #c2185b)); }
.r-dream-cast .heart[aria-pressed="false"] .glyph.heart-mark.empty { color: inherit; opacity: 0.55; }
.r-dream-cast .heart:disabled { cursor: default; }
.r-dream-cast .kept-tag { position: absolute; left: 50%; bottom: 8px; transform: translateX(-50%); padding: 2px 8px; border-radius: 9999px; font-size: 11px; font-weight: 600; background: rgba(0,0,0,0.6); color: #fff; }
.r-dream-cast .person.kept .tile > :not(.kept-tag) { opacity: 0.4; filter: grayscale(1); }
.r-dream-cast .character { display: grid; align-content: center; justify-items: center; gap: 2px; min-height: 2.6em; padding: 6px 4px; border-top: 1px solid rgba(127,127,127,0.25); border-bottom: 1px solid rgba(127,127,127,0.25); text-align: center; font-size: 13px; font-style: italic; overflow-wrap: anywhere; }
.r-dream-cast .character .note { font-size: 11px; font-style: normal; opacity: 0.6; }
/* Wide, the heart sits under the recast actor; narrow, after the character's name (below). */
.r-dream-cast .character > .heart { display: none; font-style: normal; }

.r-dream-cast.preview { height: 100%; box-sizing: border-box; padding: 8px; display: grid; }
.r-dream-cast.preview .rows { width: auto; height: 100%; min-height: 0; grid-auto-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) auto minmax(0, 1fr); column-gap: 6px; row-gap: 4px; }
.r-dream-cast.preview .person { grid-template-rows: minmax(0, 1fr) auto; gap: 3px; min-height: 0; }
.r-dream-cast.preview .tile { aspect-ratio: auto; min-height: 0; border-radius: 6px; }
.r-dream-cast.preview .initials { font-size: 15px; }
.r-dream-cast.preview .name { font-size: 10px; -webkit-line-clamp: 1; display: block; white-space: nowrap; text-overflow: ellipsis; }
.r-dream-cast.preview .character { font-size: 10px; min-height: 0; padding: 3px 2px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.r-dream-cast.preview .character .note { display: none; }
.r-dream-cast.preview .kept-tag { font-size: 9px; padding: 1px 5px; bottom: 4px; }

.r-dream-cast.edit { display: grid; gap: 12px; }
.r-dream-cast.edit .work { display: grid; gap: 6px; max-width: 480px; }
.r-dream-cast.edit .work-label { font-size: 12px; opacity: 0.85; }
.r-dream-cast.edit .poster-link { display: grid; gap: 6px; max-width: 480px; margin: 12px 0 16px; }
.r-dream-cast.edit .poster-row { display: flex; gap: 12px; align-items: flex-start; }
.r-dream-cast.edit .poster-thumb { flex: none; width: 48px; aspect-ratio: 2 / 3; border-radius: 6px; overflow: hidden; background: var(--md-surface-variant, rgba(0,0,0,0.06)); }
.r-dream-cast.edit .poster-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.r-dream-cast.edit .poster-input { flex: 1; display: grid; gap: 4px; min-width: 0; }
.r-dream-cast.edit .poster-input input { width: 100%; box-sizing: border-box; }
.r-dream-cast.edit .poster-link .note { margin: 0; font-size: 12px; opacity: 0.7; }
.r-dream-cast.edit .head .change { margin-top: 6px; padding: 0; border: 0; background: none; color: inherit; font: inherit; font-size: 13px; opacity: 0.75; text-decoration: underline; cursor: pointer; }
.r-dream-cast.edit .work-find { position: relative; }
/* In the flow, not floating: under an empty table a floating list would be cut off by the host box. */
.r-dream-cast.edit .work-find .suggest { position: static; margin-top: 4px; }
.r-dream-cast.edit .work-find input { width: 100%; box-sizing: border-box; }
.r-dream-cast.edit .work .note { margin: 0; font-size: 13px; opacity: 0.75; }
.r-dream-cast.edit .suggest .poster-face img { object-position: 50% 50%; }
.r-dream-cast.edit input { font: inherit; font-size: 14px; height: 36px; padding: 0 10px; border: 1px solid rgba(127,127,127,0.35); border-radius: 8px; background: transparent; color: inherit; box-sizing: border-box; width: 100%; min-width: 0; margin: 0; }
.r-dream-cast.edit input:focus { outline: 2px solid var(--md-primary, #2563eb); outline-offset: -1px; }
.r-dream-cast.edit .table { display: grid; grid-template-columns: 52px minmax(120px, 1fr) minmax(120px, 1fr) minmax(180px, 1.4fr) 32px; column-gap: 10px; row-gap: 8px; align-items: center; }
.r-dream-cast.edit .th { font-size: 11px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.6; }
.r-dream-cast.edit .move { display: flex; gap: 2px; }
.r-dream-cast.edit .icon { width: 24px; height: 28px; padding: 0; border: 0; border-radius: 6px; background: none; color: inherit; font: inherit; font-size: 14px; line-height: 1; opacity: 0.6; cursor: pointer; }
.r-dream-cast.edit .icon:hover:not(:disabled) { opacity: 1; background: rgba(127,127,127,0.15); }
.r-dream-cast.edit .icon:disabled { opacity: 0.2; cursor: default; }
.r-dream-cast.edit .original { display: flex; align-items: center; gap: 8px; min-width: 0; }
.r-dream-cast.edit .original .who { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.r-dream-cast.edit .face { flex: none; width: 32px; height: 40px; border-radius: 6px; overflow: hidden; position: relative; display: grid; place-items: center; background: var(--tint, rgba(127,127,127,0.18)); }
.r-dream-cast.edit .face img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 20%; }
.r-dream-cast.edit .face .initials { font-size: 12px; }
.r-dream-cast.edit .face.empty { box-sizing: border-box; background: none; border: 1px dashed rgba(127,127,127,0.45); }
.r-dream-cast.edit .recast { position: relative; display: flex; align-items: center; gap: 8px; min-width: 0; }
.r-dream-cast.edit .suggest { position: absolute; z-index: 20; top: calc(100% + 4px); left: 40px; right: 0; margin: 0; padding: 4px; list-style: none; border-radius: 10px; background: var(--md-surface-container-high, Canvas); color: inherit; box-shadow: 0 6px 24px rgba(0,0,0,0.22), 0 0 0 1px rgba(127,127,127,0.25); max-height: 280px; overflow-y: auto; }
.r-dream-cast.edit .suggest[hidden] { display: none; }
.r-dream-cast.edit .suggest li { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 6px; cursor: pointer; }
.r-dream-cast.edit .suggest li.active, .r-dream-cast.edit .suggest li:hover { background: rgba(127,127,127,0.16); }
.r-dream-cast.edit .suggest .text { display: grid; min-width: 0; }
.r-dream-cast.edit .suggest .line { font-size: 12px; opacity: 0.7; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.r-dream-cast.edit .add { justify-self: start; height: 36px; padding: 0 16px; border: 1px dashed rgba(127,127,127,0.5); border-radius: 9999px; background: none; color: inherit; font: inherit; font-size: 14px; cursor: pointer; }
/* Narrow (a phone, or a narrow column): the heading, the poster under it at the full width, then one role per line: the two portraits side by side, filling the width, and under them the original's name at the left, the recast's at the right, and the character centred between them with its heart after it. */
@container (max-width: 600px) {
  .r-dream-cast .layout, .r-dream-cast .layout.with-poster { grid-template-columns: minmax(0, 1fr); grid-template-rows: none; grid-template-areas: "head" "poster" "rows"; }
  .r-dream-cast .layout > .poster, .r-dream-cast .layout > .poster-col { width: auto; }
  .r-dream-cast.full .head { padding: 16px 16px 12px; }
  .r-dream-cast.full .layout > .poster, .r-dream-cast.full .poster-col { margin: 0 16px 28px; }
  .r-dream-cast .layout > .poster, .r-dream-cast .layout > .poster-col { margin-bottom: 28px; }
  .r-dream-cast .layout > .scroll { overflow-x: visible; }
  .r-dream-cast.full .scroll, .r-dream-cast.full .layout.with-poster > .scroll { padding: 12px 16px 16px; }
  .r-dream-cast .rows { grid-auto-flow: row; grid-template-rows: none; grid-auto-columns: auto; grid-template-columns: minmax(0, 1fr); width: auto; row-gap: 20px; }
  .r-dream-cast .role { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); grid-template-areas: "ot ot ot ot ot ot rt rt rt rt rt rt" "on on on ch ch ch ch ch ch rn rn rn"; column-gap: 0; row-gap: 8px; align-items: start; }
  /* The person and its link lay their tile and name straight into the role's grid; the link still takes the click. */
  .r-dream-cast .role > .person, .r-dream-cast .role > .person > .hit { display: contents; }
  .r-dream-cast .role > .person:first-child .tile { grid-area: ot; margin-right: 6px; }
  .r-dream-cast .role > .person:first-child .name { grid-area: on; text-align: left; }
  .r-dream-cast .role > .person:last-child .tile { grid-area: rt; margin-left: 6px; }
  .r-dream-cast .role > .person:last-child .name { grid-area: rn; text-align: right; }
  .r-dream-cast .role > .person > .heart { display: none; }
  .r-dream-cast .role > .character { grid-area: ch; display: block; border: 0; min-height: 0; padding: 0 6px; font-size: 14px; }
  .r-dream-cast .role > .character .note { display: block; }
  .r-dream-cast .role > .character > .heart { display: inline-flex; min-height: 24px; margin: -4px 0 0 4px; padding: 1px 6px 1px 4px; gap: 2px; vertical-align: middle; }
}
@media (max-width: 640px) {
  .r-dream-cast { --tile-w: 88px; --gap: 10px; }
  .r-dream-cast.edit .table { grid-template-columns: 52px minmax(0, 1fr) 32px; }
  .r-dream-cast.edit .table .th:nth-child(n+2):nth-child(-n+4) { display: none; }
  .r-dream-cast.edit .table .th:first-child { grid-column: 1 / -1; }
  .r-dream-cast.edit .character-cell, .r-dream-cast.edit .original-cell, .r-dream-cast.edit .recast { grid-column: 2; }
  .r-dream-cast.edit .move { grid-row: span 3; align-self: start; flex-direction: column; }
  .r-dream-cast.edit .remove { grid-column: 3; grid-row: span 3; align-self: start; }
}
`;

// --- Reading a body ----------------------------------------------------------

const first = (v) => (Array.isArray(v) ? v[0] : v);
const listOf = (v) => (v == null ? [] : Array.isArray(v) ? v : typeof v === "object" && Array.isArray(v["@list"]) ? v["@list"] : [v]);
const str = (v) => {
  const x = first(v);
  if (x == null) return "";
  if (typeof x === "object") return str(x["@value"] ?? x.name ?? "");
  return String(x).trim();
};

/** A body as an object: parsed text, an object as given, or null. */
export function parseBody(body) {
  if (body && typeof body === "object") return body;
  if (typeof body !== "string" || !body.trim()) return null;
  try {
    const v = JSON.parse(body);
    const node = Array.isArray(v) ? v[0] : v;
    return node && typeof node === "object" ? node : null;
  } catch {
    return null;
  }
}

/** An image value (a URL, an ImageObject, a list) as a URL, or null. */
function imageOf(v) {
  const x = first(v);
  if (!x) return null;
  if (typeof x === "string") return x;
  return typeof x === "object" ? (str(x.contentUrl) || str(x.url) || null) : null;
}

/**
 * A Person value as `{ name, sameAs, image }`, or null when it names no one.
 * A bare string is a name.
 * @returns {{ name: string, sameAs: string | null, image: string | null } | null}
 */
export function personOf(v) {
  const x = first(v);
  if (!x) return null;
  if (typeof x === "string") return x.trim() ? { name: x.trim(), sameAs: null, image: null } : null;
  if (typeof x !== "object") return null;
  const name = str(x.name);
  const sameAs = str(x.sameAs) || null;
  if (!name && !sameAs) return null;
  return { name, sameAs, image: imageOf(x.image) };
}

/**
 * The roles of a Dream Cast, in order, each `{ characterName, original,
 * actor, uncredited }`; `actor` is null when the role keeps the original.
 */
export function rolesOf(body) {
  const b = parseBody(body);
  if (!b) return [];
  return listOf(b.roles)
    .filter((r) => r && typeof r === "object")
    .map((r) => ({ characterName: str(r.characterName), original: personOf(r.originalActor), actor: personOf(r.actor), uncredited: first(r.uncredited) === true }));
}

/** The work a Dream Cast is about: `{ name, year, directors, sameAs, type, image }`; `image` is its poster. */
export function workOf(body) {
  const b = parseBody(body);
  const about = b ? first(b.about) : null;
  if (!about) return { name: "", year: "", directors: [], sameAs: null, type: null, image: null };
  if (typeof about === "string") return { name: about.trim(), year: "", directors: [], sameAs: null, type: null, image: null };
  const date = str(about.datePublished) || str(about.dateCreated) || str(about.startDate);
  return {
    name: str(about.name),
    year: /^\d{4}/.test(date) ? date.slice(0, 4) : "",
    directors: listOf(about.director).map(personOf).filter(Boolean).map((p) => /** @type {{ name: string }} */ (p).name).filter(Boolean),
    sameAs: str(about.sameAs) || null,
    type: str(about["@type"]) || null,
    image: imageOf(about.image),
  };
}

// --- The text export ---------------------------------------------------------

/**
 * The plain-text export (plans/59, the summary's block): a line naming the
 * work, a header, and one line per role. The dashes and arrows are part of
 * the format.
 */
export function toText(body) {
  const work = workOf(body);
  const b = parseBody(body);
  const title = work.name || str(b?.name) || "Untitled";
  const directors = work.directors.length > 1 ? `${work.directors.slice(0, -1).join(", ")} and ${work.directors[work.directors.length - 1]}` : work.directors[0];
  const head = `Recast of ${title}${work.year ? ` (${work.year})` : ""}${directors ? `, directed by ${directors}` : ""}.`;
  const lines = rolesOf(body).map((r) => {
    const character = `${r.characterName || "Unnamed role"}${r.uncredited ? " (uncredited)" : ""}`;
    const original = r.original?.name || "(unknown)";
    const recast = r.actor?.name || "(not recast \u2014 original kept)";
    return `${character} \u2014 ${original} \u2192 ${recast}`;
  });
  return [head, "", "Character \u2014 Original actor \u2192 My recast", ...lines].join("\n");
}

// --- Writing a body ----------------------------------------------------------

/** A Person node with what is known: `@type`, `sameAs` when there is one, `name`, `image` when there is one. */
export function personNode(p) {
  if (!p || (!p.name && !p.sameAs)) return null;
  /** @type {Record<string, unknown>} */
  const node = { "@type": "Person" };
  if (p.sameAs) node.sameAs = p.sameAs;
  node.name = p.name ?? "";
  if (p.image) node.image = p.image;
  return node;
}

/**
 * A DreamCast body from a work node and roles as `rolesOf` reads them. Roles
 * that name no character, original or recast are dropped; a role whose
 * recast is empty keeps the original (no `actor`).
 * @param {{ about: unknown, roles: ReturnType<typeof rolesOf>, name?: string | null }} parts
 */
export function castBody({ about, roles, name }) {
  const work = workOf({ about });
  const out = roles
    .filter((r) => r.characterName || r.original?.name || r.actor?.name)
    .map((r) => {
      /** @type {Record<string, unknown>} */
      const node = { "@type": "Recast", characterName: r.characterName ?? "" };
      if (r.uncredited) node.uncredited = true;
      const original = personNode(r.original);
      if (original) node.originalActor = original;
      const actor = personNode(r.actor);
      if (actor) node.actor = actor;
      return node;
    });
  return { "@context": CONTEXT, "@type": "DreamCast", name: name || (work.name ? `${work.name}, recast` : "Recast"), about: about ?? "", roles: out };
}

/** The work node a Dream Cast is about, from the thing it is made from (`params.from.entity`): its type, id, name, year, director, and poster. */
export function aboutFromEntity(entity) {
  if (!entity) return null;
  const b = parseBody(entity.body) ?? {};
  // The thing's ids: its body's sameAs, then its stored aliases (a film made from Wikidata keeps its id as an alias only).
  const sameAs = [...listOf(b.sameAs), ...(Array.isArray(entity.aliases) ? entity.aliases : [])].map((s) => str(s)).filter(Boolean);
  /** @type {Record<string, unknown>} */
  const node = { "@type": str(b["@type"]) || entity.subtype || "CreativeWork" };
  const id = sameAs.find((s) => /^imdb:tt/.test(s)) ?? sameAs.find((s) => /^(imdb|wikidata):/.test(s)) ?? sameAs[0];
  if (id) node.sameAs = id;
  node.name = str(b.name) || entity.title || "";
  const date = str(b.datePublished);
  if (date) node.datePublished = /^\d{4}/.test(date) ? date.slice(0, 4) : date;
  const directors = listOf(b.director).map(personOf).filter(Boolean).map(personNode);
  if (directors.length) node.director = directors.length === 1 ? directors[0] : directors;
  const poster = imageOf(b.image) ?? entity.preview_url ?? null;
  if (poster) node.image = poster;
  return node;
}

/**
 * The first draft from a work and its credits (plans/58, decisions 4 and 5):
 * the actors in credit order, each role kept until a recast is chosen.
 * @param {{ entity?: any, credits?: { role: string, characterName?: string, person?: { name?: string, sameAs?: string, image?: string }, uncredited?: boolean, order?: number }[] }} from
 */
export function draftFromCredits(from) {
  const about = aboutFromEntity(from?.entity) ?? "";
  const actors = (from?.credits ?? []).filter((c) => c && c.role === "actor").map((c, i) => ({ c, i })).sort((a, b) => (a.c.order ?? a.i) - (b.c.order ?? b.i) || a.i - b.i).map(({ c }) => c);
  const roles = actors.map((c) => ({ characterName: (c.characterName ?? "").trim(), original: personOf(c.person ?? null), actor: null, uncredited: c.uncredited === true }));
  return castBody({ about, roles });
}

// --- Drawing -----------------------------------------------------------------

/** One or two letters for a name: the first and last words' first letters. */
export function initials(name) {
  const words = String(name ?? "").replace(/[^\p{L}\p{N}\s'-]/gu, " ").split(/\s+/).filter((w) => /\p{L}/u.test(w));
  if (!words.length) return "?";
  const a = words[0][0];
  const b = words.length > 1 ? words[words.length - 1][0] : "";
  return (a + b).toUpperCase();
}

/** A hue for a name, so the same person's tile is the same color everywhere. */
function tint(name) {
  let h = 0;
  for (const ch of String(name ?? "")) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return `hsl(${h % 360} 32% 46%)`;
}

/**
 * What draws a person: the shared record's preview when the host gave one
 * for their id (plans/60), else the portrait the body names, sized for the
 * tile. `{ src, hash }`, or null with no picture at all.
 * @param {{ sameAs?: string | null, image?: string | null } | null | undefined} person
 * @param {Record<string, { id: string, preview?: { url: string, hash?: string | null } | null }> | undefined} people
 */
export function portraitOf(person, people) {
  const record = person?.sameAs ? people?.[person.sameAs] : undefined;
  if (record?.preview?.url) return { src: sizedImage(record.preview.url, PORTRAIT_WIDTH), hash: record.preview.hash ?? null };
  return person?.image ? { src: sizedImage(person.image, PORTRAIT_WIDTH), hash: null } : null;
}

/** The portrait, or the initials on a tile of the same size when there is none or it fails to load (a blurred placeholder stays when the record gave a hash). */
function tile(tag, person, extra, people) {
  const letters = el("span.initials", { "aria-hidden": "true" }, initials(person?.name));
  const picture = portraitOf(person, people);
  const src = safeSrc(picture?.src);
  /** @type {HTMLElement} */
  let box;
  if (src) {
    box = cover(tag, src, picture?.hash);
    const img = box.querySelector("img");
    if (img) {
      const failed = img.onerror;
      img.onerror = (e) => { failed?.call(img, e); if (!picture?.hash) box.prepend(letters); };
      img.setAttribute("decoding", "async");
    }
  } else {
    box = el(tag);
    box.append(letters);
  }
  box.style.setProperty("--tint", tint(person?.name));
  if (extra) box.append(extra);
  return box;
}

/**
 * One person's tile and name, and under a casting its heart (plans/61). With
 * a record behind them (`env.people`) and a way to open it (`env.open`), the
 * tile and name are one link to the record's page (plans/60); a click posts
 * `{ open: id }` and the host navigates.
 */
function personCell(person, { kept = false, label, heart = null } = {}, env = {}) {
  const parts = [
    tile("div.tile", person, kept ? el("span.kept-tag", "kept") : null, env.people),
    el("div.name", person?.name || ""),
  ];
  const id = person?.sameAs ? env.people?.[person.sameAs]?.id : null;
  const inner = id && env.open
    ? el("a.hit", { onclick: (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); env.open(id); } }, parts)
    : el("div.hit", parts);
  // A site-relative address: el's href check takes absolute URLs only, and the page is on the host's origin.
  if (id && env.open) inner.setAttribute("href", `/e/${encodeURIComponent(id)}`);
  return el(`div.person${kept ? ".kept" : ""}`, { "aria-label": label }, [inner, heart]);
}

/** The most used emoji of some reactions, the heart first on a tie. */
function topOf(r) {
  let best = null;
  for (const [e, n] of Object.entries(r?.counts ?? {})) if (n > 0 && (!best || n > best[1] || (n === best[1] && e === HEART))) best = [e, n];
  return best?.[0] ?? null;
}

/**
 * The heart under a casting: the viewer's own emoji, else the most used, with
 * the total. A tap gives or takes back the heart; a right click or a long
 * press asks the host for the picker at the button.
 */
function heartButton(part, r, port, readonly, who) {
  const mine = r?.mine ?? null;
  const total = r?.total ?? 0;
  const shown = mine ?? topOf(r) ?? HEART;
  const glyph = el(`span.glyph${shown === HEART ? ".heart-mark" : ""}${shown === HEART && !mine && total === 0 ? ".empty" : ""}`, { "aria-hidden": "true" }, shown === HEART && !mine && total === 0 ? "\u2661" : shown);
  const label = readonly ? `${total} ${total === 1 ? "reaction" : "reactions"} for ${who}` : mine ? `Take back your ${mine === HEART ? "heart" : mine} for ${who}` : `Heart ${who}`;
  const button = el("button.heart", { type: "button", "data-own-menu": "", "aria-pressed": mine ? "true" : "false", "aria-label": label, title: readonly ? label : "Heart; hold or right click for more", disabled: readonly ? "" : null }, [glyph, total > 0 ? el("span.count", String(total)) : null]);
  if (readonly) return button;
  let timer = null;
  let swallow = false;
  const pick = () => {
    const b = button.getBoundingClientRect();
    port.post({ heart: { part, pick: { left: b.left, top: b.top, width: b.width, height: b.height } } });
  };
  button.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") return;
    clearTimeout(timer);
    timer = setTimeout(() => { swallow = true; pick(); }, LONG_PRESS_MS);
  });
  for (const t of ["pointerup", "pointercancel", "pointerleave"]) button.addEventListener(t, () => clearTimeout(timer));
  button.addEventListener("contextmenu", (e) => { e.preventDefault(); clearTimeout(timer); pick(); });
  button.addEventListener("click", () => {
    if (swallow) { swallow = false; return; }
    port.post({ heart: { part, emoji: mine ? null : HEART } });
  });
  return button;
}

/** The three rows for these roles: one column each, the original over the character over the recast. Each role is a `div.role`; wide, it is `display: contents`, so its three cells sit in the rows' columns; narrow, it is its own block. */
function rows(roles, env, hearts = null) {
  const cells = roles.map((r) => {
    const kept = !r.actor;
    // Two of the same heart: under the recast actor when wide, after the character when narrow; the other is display: none.
    const heartOf = () => hearts && r.part ? heartButton(r.part, hearts.parts[r.part], hearts.port, hearts.readonly, `${r.actor?.name ?? ""} as ${r.characterName || "this role"}`) : null;
    const heart = heartOf();
    return el("div.role", { role: "row" }, [
      personCell(r.original, { label: r.original?.name ? `Originally ${r.original.name}` : undefined }, env),
      el("div.character", [r.characterName || "", r.uncredited ? el("span.note", "uncredited") : null, heartOf()]),
      personCell(kept ? r.original : r.actor, { kept, label: kept ? "Kept" : `Recast as ${r.actor?.name}`, heart }, env),
    ]);
  });
  return el("div.rows", { role: "table" }, cells);
}

/** The roles with each casting's part key, from the same body: `part` is null for a kept role. */
export function castingsOf(body) {
  const b = parseBody(body);
  if (!b) return [];
  const keys = new Map(partsOf(PARTS, { roles: listOf(b.roles) }).map((x) => [x.index, x.key]));
  const out = [];
  listOf(b.roles).forEach((r, i) => {
    if (!r || typeof r !== "object") return;
    out.push({ characterName: str(r.characterName), original: personOf(r.originalActor), actor: personOf(r.actor), uncredited: first(r.uncredited) === true, part: keys.get(i) ?? null });
  });
  return out;
}

function one(host, p, port) {
  const work = workOf(p.body);
  const roles = castingsOf(p.body);
  // Hearts on castings only where the host says the thing is an item (it passes parts, even empty).
  const hearts = p.parts && typeof p.parts === "object" ? { parts: p.parts, port, readonly: Boolean(p.readonly) } : null;
  const title = work.name || str(parseBody(p.body)?.name);
  // Who made the Recast, when the host knows (plans/59).
  const maker = str(p.maker?.name) || (str(p.maker?.handle) ? `@${str(p.maker.handle)}` : "");
  // Links go to a record's page only where the drawing is read, not edited (plans/60).
  const env = { people: p.people, open: p.mode === "one" ? (id) => port.post({ open: id }) : null };
  const film = work.sameAs ? p.people?.[work.sameAs]?.preview : null;
  const src = safeSrc(film?.url ? sizedImage(film.url, POSTER_WIDTH) : work.image ? sizedImage(work.image, POSTER_WIDTH) : null);
  // With a poster the maker sits under it; without one, after the director on the heading's line (plans/59).
  const byLine = maker && !src;
  const head = title || work.directors.length || byLine ? el("header.head", [
    title ? el("h1", [title, work.year ? el("span.year", ` (${work.year})`) : null]) : null,
    work.directors.length || byLine ? el("p.by", [work.directors.length ? `Directed by ${work.directors.join(", ")}` : null, work.directors.length && byLine ? " · " : null, byLine ? el("span.maker", `Recast by ${maker}`) : null]) : null,
  ]) : null;
  let poster = null;
  if (src) {
    poster = cover("div.poster", src, film?.hash ?? null);
    const img = poster.querySelector("img");
    img?.setAttribute("alt", title ? `${title} poster` : "Poster");
    img?.setAttribute("decoding", "async");
    // A poster that fails with no hash to stand in for it goes, as before.
    if (img && !film?.hash) img.onerror = () => poster.remove();
  }
  const credit = poster && maker ? el("p.recast-by", [el("span.label", "Recast by "), el("span.maker", maker)]) : null;
  const share = shareButton(p.share);
  const posterCol = poster ? el("div.poster-col", [poster, credit, share]) : null;
  // Without a poster, Share ends the heading.
  if (!poster && share && head) head.append(share);
  host.replaceChildren(el("div.r-dream-cast", { class: `r-dream-cast ${p.display === "inline" ? "inline" : "full"}` }, [
    el(`div.layout${poster ? ".with-poster" : ""}`, [
      head,
      posterCol,
      roles.length ? el("div.scroll", rows(roles, env, hearts)) : null,
    ]),
  ]));
}

const SVG = "http://www.w3.org/2000/svg";

/** The share glyph: a box with an arrow up out of it, as the system draws Share. */
function shareGlyph() {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  for (const d of ["M12 3v12", "M7.5 7.5 12 3l4.5 4.5", "M8 10H6v10h12V10h-2"]) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.8");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
  }
  return svg;
}

/**
 * Share for the item, when the host gives its address (`params.share`): the
 * system share sheet where the browser has one (Messages among its targets
 * on iPhone, iPad and Mac), else the address copied, and the label says so.
 */
function shareButton(share) {
  const url = typeof share?.url === "string" && /^https?:\/\//.test(share.url) ? share.url : null;
  if (!url) return null;
  const title = typeof share.title === "string" ? share.title : "";
  const label = el("span", "Share");
  const button = el("button.share", { type: "button", "aria-label": `Share ${title || "this"}` }, [shareGlyph(), label]);
  let timer = 0;
  button.addEventListener("click", async () => {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        if (e?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      label.textContent = "Copied";
      clearTimeout(timer);
      timer = setTimeout(() => { label.textContent = "Share"; }, 1500);
    } catch {
      // The clipboard refused; the item's menu has Copy link.
    }
  });
  return button;
}

function preview(host, p) {
  const roles = rolesOf(p.body).slice(0, PREVIEW_ROLES);
  host.replaceChildren(el("div.r-dream-cast.preview", roles.length ? rows(roles, { people: p.people, open: null }) : null));
}

// --- Editing -----------------------------------------------------------------

let uid = 0;

/**
 * The editor. With no work yet, the work field finds a film or series by name
 * (the host's lookup); choosing one asks the host for it with its credits
 * (`port.post({ from })`), and the answer redraws the editor with that cast
 * imported, as if it had been made from the film.
 */
function edit(host, p, port) {
  let fromId = p.from?.entity?.id ?? null;
  let session = null;
  const reset = () => {
    session.dispose();
    fromId = null;
    session = editor(host, { ...p, body: undefined, from: undefined, lookup: undefined }, port, reset);
  };
  session = editor(host, p, port, reset);
  return {
    update(next) {
      if ("from" in next && next.from !== undefined && (next.from?.entity?.id ?? null) !== fromId) {
        if (!next.from) { session.unfound?.(); return; }
        fromId = next.from.entity.id;
        session.dispose();
        session = editor(host, { ...next, body: undefined, lookup: undefined }, port, reset);
        return;
      }
      session.update(next);
    },
    dispose() {
      session.dispose();
    },
  };
}

/** One drawing of the editor: a row per role, a recast field each with suggestions from the host's Person lookup; every change posts the draft. */
function editor(host, p, port, reset) {
  const fromBody = parseBody(p.body);
  const start = fromBody ? fromBody : p.from ? draftFromCredits(p.from) : castBody({ about: "", roles: [] });
  let about = first(start.about) ?? "";
  /** The work's page link, carried when the work is renamed or chosen again. */
  const posterLink = () => (about && typeof about === "object" && typeof about.url === "string" && about.url ? { url: about.url } : {});
  const name = fromBody ? str(fromBody.name) : null;
  const roles = rolesOf(start).map((r) => ({ ...r, key: ++uid }));
  const listId = `r-dream-cast-suggest-${++uid}`;

  const post = () => {
    const body = castBody({ about, roles, name });
    port.post({ draft: { body: JSON.stringify(body), title: p.title ?? body.name, subtype: "DreamCast" } });
  };

  // The one open suggestion list: the field it belongs to, the role, the query asked for, the results, the highlighted one.
  /** @type {{ role: any, input: HTMLInputElement, cell: { face: HTMLElement, key: string | null }, list: HTMLElement, q: string, results: any[], active: number } | null} */
  let open = null;
  let timer = 0;
  const close = () => {
    if (!open) return;
    open.list.hidden = true;
    open.list.replaceChildren();
    open.input.setAttribute("aria-expanded", "false");
    open.input.removeAttribute("aria-activedescendant");
    open = null;
  };
  // The small portrait beside a recast field: the picked person's, or an empty tile while the text is a name only.
  const setFace = (cell, person) => {
    const key = person?.sameAs ?? null;
    if (key === cell.key) return;
    const next = key ? tile("div.face", person) : el("div.face.empty");
    cell.face.replaceWith(next);
    cell.face = next;
    cell.key = key;
  };

  const pick = (state, result) => {
    state.role.actor = { name: result.name ?? "", sameAs: result.sameAs ?? null, image: result.image ?? null };
    state.input.value = state.role.actor.name;
    setFace(state.cell, state.role.actor);
    close();
    post();
  };

  const drawList = () => {
    if (!open) return;
    const state = open;
    state.list.replaceChildren(...state.results.map((r, i) => el(`li${i === state.active ? ".active" : ""}`, {
      id: `${listId}-${i}`, role: "option", "aria-selected": i === state.active ? "true" : "false",
      onmousedown: (e) => { e.preventDefault(); pick(state, r); },
    }, [tile("div.face", r), el("div.text", [el("span", r.name ?? ""), r.description ? el("span.line", r.description) : null])])));
    state.list.hidden = state.results.length === 0;
    state.input.setAttribute("aria-expanded", state.results.length ? "true" : "false");
    if (state.active >= 0) state.input.setAttribute("aria-activedescendant", `${listId}-${state.active}`);
    else state.input.removeAttribute("aria-activedescendant");
  };

  const table = el("div.table", { role: "table" });
  const build = () => {
    close();
    const cells = [el("div.th", ""), el("div.th", "Character"), el("div.th", "Original actor"), el("div.th", "My recast"), el("div.th", "")];
    roles.forEach((role, i) => {
      const moveUp = el("button.icon", { type: "button", title: "Move up", "aria-label": `Move ${role.characterName || "role"} up`, disabled: i === 0 ? "" : null, onclick: () => { roles.splice(i - 1, 0, roles.splice(i, 1)[0]); build(); post(); } }, "\u2191");
      const moveDown = el("button.icon", { type: "button", title: "Move down", "aria-label": `Move ${role.characterName || "role"} down`, disabled: i === roles.length - 1 ? "" : null, onclick: () => { roles.splice(i + 1, 0, roles.splice(i, 1)[0]); build(); post(); } }, "\u2193");
      const character = el("input", { type: "text", value: role.characterName, placeholder: "Character", "aria-label": "Character", oninput: (e) => { role.characterName = e.target.value; post(); } });
      const original = role.fixed !== false && role.original?.name
        ? el("div.original", [tile("div.face", role.original), el("span.who", role.original.name)])
        : el("div.original", [el("div.face.empty"), el("input", { type: "text", value: role.original?.name ?? "", placeholder: "Original actor", "aria-label": "Original actor", oninput: (e) => { role.fixed = false; role.original = e.target.value.trim() ? { name: e.target.value, sameAs: null, image: null } : null; post(); } })]);
      const cell = { face: role.actor?.sameAs ? tile("div.face", role.actor) : el("div.face.empty"), key: role.actor?.sameAs ?? null };
      const list = el("ul.suggest", { id: `${listId}-${role.key}`, role: "listbox", hidden: "" });
      const input = el("input", {
        type: "text", value: role.actor?.name ?? "", placeholder: role.original?.name ? `Keep ${role.original.name}` : "Recast", "aria-label": `Recast ${role.characterName || "role"}`,
        autocomplete: "off", spellcheck: "false", role: "combobox", "aria-autocomplete": "list", "aria-expanded": "false", "aria-controls": `${listId}-${role.key}`,
        oninput: (e) => {
          const q = e.target.value;
          const picked = role.actor;
          // Free text stays a name only; a picked person stays picked while the text is still their name.
          role.actor = q.trim() ? (picked?.sameAs && picked.name === q ? picked : { name: q, sameAs: null, image: null }) : null;
          setFace(cell, role.actor);
          post();
          clearTimeout(timer);
          if (!q.trim()) { close(); return; }
          if (!open || open.input !== input) { close(); open = { role, input, cell, list, q: "", results: [], active: -1 }; }
          timer = setTimeout(() => { if (open?.input === input) { open.q = q.trim(); port.post({ lookup: { class: "Person", q: q.trim() } }); } }, 180);
        },
        onkeydown: (e) => {
          if (!open || open.input !== input || !open.results.length) return;
          if (e.key === "ArrowDown") { e.preventDefault(); open.active = (open.active + 1) % open.results.length; drawList(); }
          else if (e.key === "ArrowUp") { e.preventDefault(); open.active = (open.active - 1 + open.results.length) % open.results.length; drawList(); }
          else if (e.key === "Enter" && open.active >= 0) { e.preventDefault(); pick(open, open.results[open.active]); }
          else if (e.key === "Escape") { e.preventDefault(); close(); }
        },
        onblur: () => { if (open?.input === input) close(); },
      });
      const remove = el("button.icon.remove", { type: "button", title: "Remove", "aria-label": `Remove ${role.characterName || "role"}`, onclick: () => { roles.splice(i, 1); build(); post(); } }, "\u00d7");
      cells.push(
        el("div.move", [moveUp, moveDown]),
        el("div.character-cell", character),
        el("div.original-cell", original),
        el("div.recast", [cell.face, input, list]),
        remove,
      );
    });
    table.replaceChildren(...cells);
  };

  const add = el("button.add", { type: "button", onclick: () => { roles.push({ characterName: "", original: null, actor: null, uncredited: false, key: ++uid, fixed: false }); build(); post(); } }, "Add a role");
  // With no work to start from, the work is found by name: a pick imports its cast (plans/59); text with no pick stays a name.
  /** @type {{ q: string, results: any[], active: number } | null} */
  let workOpen = null;
  let workTimer = 0;
  const workList = el("ul.suggest", { id: `${listId}-work`, role: "listbox", hidden: "" });
  const workNote = el("p.note", { hidden: "" });
  const closeWork = () => { workOpen = null; workList.hidden = true; workList.replaceChildren(); workInput?.setAttribute("aria-expanded", "false"); };
  const pickWork = (r) => {
    closeWork();
    workInput.value = r.name ?? "";
    about = { "@type": r.class ?? "Movie", sameAs: r.sameAs, name: r.name ?? "", ...posterLink() };
    post();
    workNote.hidden = false;
    workNote.textContent = `Importing the cast of ${r.name}…`;
    port.post({ from: { class: r.class ?? "Movie", sameAs: r.sameAs } });
  };
  const drawWork = () => {
    if (!workOpen) return;
    const state = workOpen;
    workList.replaceChildren(...state.results.map((r, i) => el(`li${i === state.active ? ".active" : ""}`, {
      id: `${listId}-work-${i}`, role: "option", "aria-selected": i === state.active ? "true" : "false",
      onmousedown: (e) => { e.preventDefault(); pickWork(r); },
    }, [r.image ? el("div.face.poster-face", [el("img", { alt: "", src: safeSrc(r.image) ?? "", referrerpolicy: "no-referrer", loading: "lazy" })]) : el("div.face.empty"), el("div.text", [el("span", r.name ?? ""), r.description ? el("span.line", r.description) : null])])));
    workList.hidden = state.results.length === 0;
    workInput.setAttribute("aria-expanded", state.results.length ? "true" : "false");
  };
  const workInput = !about || typeof about === "string" || !first(about)?.sameAs ? el("input", {
    type: "text", value: typeof about === "string" ? about : str(about?.name), placeholder: "Find a film or series", "aria-label": "Film or series",
    autocomplete: "off", spellcheck: "false", role: "combobox", "aria-autocomplete": "list", "aria-expanded": "false", "aria-controls": `${listId}-work`,
    oninput: (e) => {
      const q = e.target.value.trim();
      about = q || posterLink().url ? { "@type": "Movie", name: q, ...posterLink() } : "";
      workNote.hidden = true;
      post();
      clearTimeout(workTimer);
      if (!q) { closeWork(); return; }
      workOpen ??= { q: "", results: [], active: -1 };
      workTimer = setTimeout(() => {
        if (!workOpen) return;
        workOpen.q = q;
        workOpen.results = [];
        for (const cls of WORK_CLASSES) port.post({ lookup: { class: cls, q } });
      }, 220);
    },
    onkeydown: (e) => {
      if (!workOpen || !workOpen.results.length) return;
      if (e.key === "ArrowDown") { e.preventDefault(); workOpen.active = (workOpen.active + 1) % workOpen.results.length; drawWork(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); workOpen.active = (workOpen.active - 1 + workOpen.results.length) % workOpen.results.length; drawWork(); }
      else if (e.key === "Enter" && workOpen.active >= 0) { e.preventDefault(); pickWork(workOpen.results[workOpen.active]); }
      else if (e.key === "Escape") { e.preventDefault(); closeWork(); }
    },
    onblur: () => closeWork(),
  }) : null;
  const workField = workInput ? el("div.work", [el("span.work-label", "Film or series"), el("div.work-find", [workInput, workList]), workNote]) : null;
  const work = workOf({ about });
  // A chosen work can be swapped: "Change" starts over with the search field (the roles go with the work).
  const change = el("button.change", { type: "button", onclick: () => reset?.() }, "Change");
  // The poster from a link (plans/59): a page's preview image, or an image itself, read by the host when the Dream Cast is saved.
  const posterThumb = el("div.poster-thumb", { hidden: "" });
  const drawThumb = () => {
    const src = about && typeof about === "object" ? safeSrc(imageOf(about.image)) : null;
    posterThumb.hidden = !src;
    posterThumb.replaceChildren(...(src ? [el("img", { alt: "", src, referrerpolicy: "no-referrer" })] : []));
  };
  const posterNote = el("p.note", "Paste a link to the film's page (IMDb, Wikipedia, TMDB) or to an image. The poster is read from it when you save.");
  const posterInput = el("input", {
    type: "url", inputmode: "url", value: posterLink().url ?? "", placeholder: "https://", "aria-label": "Poster link", autocomplete: "off", spellcheck: "false",
    oninput: (e) => {
      const url = e.target.value.trim();
      const node = about && typeof about === "object" ? { ...about } : { "@type": "Movie", name: typeof about === "string" ? about : "" };
      // A new link replaces the poster: the old image goes, and saving reads the new one.
      delete node.image;
      if (/^https?:\/\/\S+$/i.test(url)) node.url = url;
      else delete node.url;
      about = node;
      drawThumb();
      post();
    },
  });
  const posterField = el("div.poster-link", [el("span.work-label", "Poster"), el("div.poster-row", [posterThumb, el("div.poster-input", [posterInput, posterNote])])]);
  drawThumb();
  const head = workField ?? el("header.head", [el("h1", [work.name, work.year ? el("span.year", ` (${work.year})`) : null]), work.directors.length ? el("p.by", `Directed by ${work.directors.join(", ")}`) : null, change]);
  host.replaceChildren(el("div.r-dream-cast.edit", [head, posterField, table, add]));
  build();
  post();

  return {
    update(next) {
      const answer = next.lookup;
      if (answer && workOpen && answer.q === workOpen.q) {
        // Films and series answer separately; a hit is kept once, films first.
        const seen = new Set(workOpen.results.map((r) => r.sameAs));
        const cls = WORK_CLASSES.includes(answer.class) ? answer.class : "Movie";
        for (const r of Array.isArray(answer.results) ? answer.results : []) if (r?.name && r.sameAs && !seen.has(r.sameAs)) { seen.add(r.sameAs); workOpen.results.push({ ...r, class: cls }); }
        workOpen.results = workOpen.results.sort((x, y) => WORK_CLASSES.indexOf(x.class) - WORK_CLASSES.indexOf(y.class)).slice(0, 8);
        workOpen.active = workOpen.results.length ? 0 : -1;
        drawWork();
        return;
      }
      if (!answer || !open || answer.q !== open.q) return;
      open.results = Array.isArray(answer.results) ? answer.results.filter((r) => r && r.name).slice(0, 8) : [];
      open.active = open.results.length ? 0 : -1;
      drawList();
    },
    unfound() {
      workNote.hidden = false;
      workNote.textContent = "Couldn't import that cast. Add the roles by hand.";
    },
    dispose() {
      clearTimeout(timer);
      clearTimeout(workTimer);
    },
  };
}

export default defineRenderer({ style: ["dream-cast", CSS], one, preview, edit });
