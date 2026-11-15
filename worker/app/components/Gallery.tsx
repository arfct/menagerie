import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PageHeader } from "./PageHeader";
import { Link } from "../lib/nav";
import { Icon } from "./Icon";
import { listTypes } from "@menagerie/spec/catalog";
import type { LabelPlacement } from "../lib/gallery/scene";
import { GALLERY_TYPES } from "../lib/gallery/types";
import { plural } from "../lib/format";
import { surfaceColor } from "../lib/theme";
import { typeMeta } from "../lib/types";
import registry from "@menagerie/renderers/renderers.json";
import { lookup, makers } from "@menagerie/renderers/registry";

/** The maker to open for a gallery type (its registry key), when its renderer has an edit mode. */
function makerFor(type: string): string | null {
  // The registry key (application/ld+json;Palette), not the media type: every type made as JSON-LD shares one (plans/43).
  return makers(registry).find((m) => typeMeta({ media_type: m.media_type, subtype: m.subtype }).key === type)?.key ?? null;
}

// The Gallery (plans/11): an endless hex field of the types behind
// the page, fading under the band and the column, with the mark at its
// origin. Each object's accent takes the hue of its place in the field,
// a color wheel around the mark (plans/46). The types a person saves are lit and carry their counts, the rest
// faded; the summary sits beside the title in the band. Any object opens a card where it was clicked: a lit type
// says how many and where; a faded one describes the type.

export interface TypeCount {
  media_type: string;
  subtype: string | null;
  count: number;
}

const TYPES: Record<string, { plural: string; about: string }> = {
  place: { plural: "Places", about: "Restaurants, shops, parks, and anywhere else, with the address, the hours, and a map." },
  film: { plural: "Films", about: "One record per film, with the year, the director, and where to watch it." },
  music: { plural: "Music", about: "Albums, songs, and playlists, with the artist and a link to listen." },
  palette: { plural: "Palettes", about: "Colors as swatches, with the values to copy." },
  recipe: { plural: "Recipes", about: "Ingredients and steps, set out to cook from." },
  book: { plural: "Books", about: "One record per edition, with the cover, the author, and where you heard of it." },
  trail: { plural: "Trails", about: "Routes on a map, with the distance and the climb." },
  prompt: { plural: "Prompts", about: "Prompts and agent configurations, ready to copy." },
  product: { plural: "Products", about: "Things you own or want, with the maker and a link." },
  app: { plural: "Apps", about: "Apps, with the platforms they run on and where to get them." },
  wine: { plural: "Wine", about: "Bottles, with the producer, the vintage, and the grape." },
  bookmark: { plural: "Bookmarks", about: "Links worth saving, with the page's title and preview." },
  site: { plural: "Sites", about: "Small HTML sites, saved whole and shown as they are." },
  terminal: { plural: "Terminal configs", about: "Terminal configurations and dotfiles." },
  contact: { plural: "Contacts", about: "People and their details, as a card." },
  font: { plural: "Fonts", about: "Typefaces, with a specimen." },
  keyboard: { plural: "Keyboard configs", about: "Keyboard layouts and configurations." },
  gmail: { plural: "Mail filters", about: "Mail filters, ready to import." },
  workout: { plural: "Workouts", about: "Workouts, with the sets and the reps." },
  search: { plural: "Searches", about: "Custom search engines for the browser." },
  marble: { plural: "Marbles", about: "Glass marbles drawn from a color and a seed: swirls, cat's eyes, and ribbon cores. Make one, then shuffle until it's yours." },
};
// The catalog's descriptions win where it has one (plans/18); the gallery keeps copy for the types it models that the catalog does not describe yet.
for (const t of listTypes()) if (t.about && TYPES[t.key]) TYPES[t.key] = { plural: t.plural, about: t.about };

const GALLERY_KEYS = new Set(GALLERY_TYPES.map((t) => t.key as string));
// The app's type keys that the gallery draws under another name.
const ALIASES: Record<string, string> = { link: "bookmark" };
const CATALOG_KEY: Record<string, string> = Object.fromEntries(Object.entries(ALIASES).map(([k, v]) => [v, k]));
/**
 * A type is supported when the registry has a renderer for it beyond the
 * text and any-type fallbacks (plans/42): lighting a type in the Gallery is
 * its registry line, not a flag kept here.
 */
function supported(galleryKey: string): boolean {
  const key = CATALOG_KEY[galleryKey] ?? galleryKey;
  const t = listTypes().find((x) => x.key === key);
  if (!t) return false;
  const matched = lookup(registry, t.media_type, t.media_type === "application/ld+json" ? t.type : null).matched;
  return matched !== "*/*" && (matched !== "text/plain" || t.media_type === "text/plain");
}

/** Counts by gallery type, plus the things that have no miniature yet. */
export function galleryCounts(types: TypeCount[]): { counts: Map<string, number>; other: number; total: number } {
  const counts = new Map<string, number>();
  let other = 0;
  let total = 0;
  for (const k of types) {
    const key = typeMeta({ media_type: k.media_type, subtype: k.subtype }).key;
    const g = ALIASES[key] ?? key;
    total += k.count;
    if (GALLERY_KEYS.has(g)) counts.set(g, (counts.get(g) ?? 0) + k.count);
    else other += k.count;
  }
  return { counts, other, total };
}

/** The gallery's key for a type, or null when the field has no object for it. */
export function galleryKeyOf(t: { media_type: string; subtype: string | null }): string | null {
  const key = typeMeta(t).key;
  const g = ALIASES[key] ?? key;
  return GALLERY_KEYS.has(g) ? g : null;
}

/** The page's colors, read once, for the scene's floor and the mark. */
function pageColors() {
  const css = getComputedStyle(document.documentElement);
  return { ink: css.getPropertyValue("--md-on-surface").trim() || "#23241f", accent: css.getPropertyValue("--md-primary").trim() || "#1f5a3f" };
}

/**
 * `caption` replaces the summary in the band (the about page uses it), and
 * `variant` "about" puts the field in a strip under the page's text on a
 * phone instead of behind it.
 */
export function Gallery({ types, caption, variant = "gallery", highlight = null }: { types: TypeCount[]; caption?: ReactNode; variant?: "gallery" | "about"; /** A type to light without a count: what was just pasted on the signed-out Gallery (#126). */ highlight?: { media_type: string; subtype: string | null } | null }) {
  const { counts, total } = useMemo(() => galleryCounts(types), [types]);
  const lit = useMemo(() => new Set(counts.keys()), [counts]);
  const highlighted = highlight ? galleryKeyOf(highlight) : null;
  const litKey = [...new Set([...lit, ...(highlighted ? [highlighted] : [])])].sort().join(",");
  const containerRef = useRef<HTMLDivElement>(null);
  const [labels, setLabels] = useState<LabelPlacement[]>([]);
  const [selected, setSelected] = useState<{ type: string; x: number; y: number } | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  // The labels live in the scene (a plaque per lit object), so they scroll,
  // lift, and fog with their objects; the scene is rebuilt when they change.
  const labelsKey = [...counts.entries()].sort().map(([k, n]) => `${k}:${n}`).join(",");

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let handle: { dispose(): void } | undefined;
    // The field fills the window; its origin, and the mark, sit at the middle
    // of the content, right of the column and below the band on desktop.
    const desktop = window.matchMedia("(min-width: 640px)").matches;
    const onSelect = (type: string | null) => setSelected(type ? { type, ...pointer.current } : null);
    if (import.meta.env.SSR) return;
    import("../lib/gallery/scene").then(({ createGallery }) => {
      if (cancelled || !container) return;
      handle = createGallery(container, setLabels, {
        layout: "infinite",
        // Desktop packs the seats a quarter closer; objects keep their size.
        spacing: desktop ? 0.75 : 1,
        // With nothing saved yet, every type shows at full color; dimming starts with the first save.
        lit: litKey ? new Set(litKey.split(",")) : undefined,
        onSelect,
        background: surfaceColor(),
        markColors: pageColors(),
        originOffset: desktop ? { x: 140, y: 40 } : { x: 0, y: 32 },
        labels: new Map([...counts.entries()].map(([k, n]) => [k, { title: TYPES[k]?.plural ?? k, count: n }])),
        // Color as place (plans/46): each accent takes its seat's hue, a full
        // wheel around the mark across both axes of the floor.
        color: "accent",
        span: "wheel",
        order: "rank",
        fill: true,
        axes: "two",
      });
    });
    return () => {
      cancelled = true;
      handle?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [litKey, labelsKey]);

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selected]);

  const summary =
    lit.size === 0
      ? "Nothing saved yet."
      : `${plural(lit.size, "type")} saved, ${plural(total, "thing")} in all.`;
  const hovered = labels.find((l) => l.hovered && l.visible);
  const hoveredType = hovered?.key.split("#")[0] ?? "";

  return (
    <>
      {variant === "gallery" && <h1 className="sr-only">Gallery</h1>}
      <PageHeader caption={caption ?? summary} />
      <div
        ref={containerRef}
        className={`field-layer ${variant === "about" ? "field-fade-about" : "field-fade-shell"}`}
        onPointerDown={(e) => (pointer.current = { x: e.clientX, y: e.clientY })}
      />
      {/* Lit objects carry their labels in the scene; an unlit one names itself on hover. */}
      {hovered && !counts.has(hoveredType) && (
        <div className="pointer-events-none fixed z-20 whitespace-nowrap" style={{ left: hovered.x, top: hovered.y, transform: "translate(-50%, -100%)" }}>
          <span className="type-tag">{TYPES[hoveredType]?.plural ?? hovered.label}<span className="muted"> · not saved yet</span></span>
        </div>
      )}
      {selected && <TypeCard type={selected.type} count={counts.get(selected.type) ?? 0} x={selected.x} y={selected.y} onClose={() => setSelected(null)} />}
    </>
  );
}

/** Where the card goes once its size is known: below the click, or above it when that runs off the bottom, and never past an edge. */
function placeCard(x: number, y: number, w: number, h: number): { left: number; top: number } {
  const margin = 12;
  const vw = window.innerWidth;
  const vh = window.visualViewport?.height ?? window.innerHeight;
  const left = Math.max(margin, Math.min(x - w / 2, vw - w - margin));
  const below = y + 16;
  const top = below + h + margin <= vh ? below : Math.max(margin, Math.min(y - 16 - h, vh - h - margin));
  return { left, top };
}

function TypeCard({ type, count, x, y, onClose }: { type: string; count: number; x: number; y: number; onClose: () => void }) {
  const info = TYPES[type];
  const name = info?.plural ?? type;
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  // Measured after it renders, so a long description or a short window never clips it.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const r = el.getBoundingClientRect();
      setAt(placeCard(x, y, r.width, r.height));
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [x, y, type]);
  return (
    <div ref={ref} className="type-card fixed z-30 w-[min(280px,80vw)]" style={at ? { left: at.left, top: at.top } : { left: 8, top: 8, visibility: "hidden" }} role="dialog" aria-label={name}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 grow">
          <p className="type-label">{count ? `${plural(count, "thing")} saved` : "Not saved yet"}</p>
          <p className="title-serif mt-1 text-[22px] leading-tight">{name}</p>
        </div>
        <button type="button" className="btn btn-icon -mr-2 -mt-2" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </div>
      <p className="body-medium mt-2">{info?.about}</p>
      <p className="mt-3 label-large">
        {count ? (
          <Link to="/collections" className="text-primary">Your collections</Link>
        ) : makerFor(type) ? (
          <Link to={`/add?make=${encodeURIComponent(makerFor(type)!)}`} className="text-primary">Make your first</Link>
        ) : supported(type) ? (
          <Link to="/add" className="text-primary">Save your first</Link>
        ) : (
          <span className="muted">Menagerie will learn to save these.</span>
        )}
      </p>
    </div>
  );
}
