import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { Icon } from "./Icon";
import type { LabelPlacement } from "../lib/gallery/scene";
import { GALLERY_TYPES } from "../lib/gallery/types";
import { plural } from "../lib/format";
import { surfaceColor } from "../lib/theme";
import { typeMeta } from "../lib/types";

// The Gallery (plans/11): the twenty kinds as miniatures, the kinds a person
// saves lit and labeled with a count, the rest dimmed. Any kind opens a card:
// a lit one says how many and where; a dimmed one says what it holds.

export interface KindCount {
  media_type: string;
  subtype: string | null;
  count: number;
}

const KINDS: Record<string, { plural: string; about: string }> = {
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
};

const GALLERY_KEYS = new Set(GALLERY_TYPES.map((t) => t.key as string));
const SUPPORTED = new Set(GALLERY_TYPES.filter((t) => t.supported).map((t) => t.key as string));
// The app's type keys that the gallery draws under another name.
const ALIASES: Record<string, string> = { link: "bookmark" };

/** Counts by gallery kind, plus the things that have no miniature yet. */
export function galleryCounts(kinds: KindCount[]): { counts: Map<string, number>; other: number; total: number } {
  const counts = new Map<string, number>();
  let other = 0;
  let total = 0;
  for (const k of kinds) {
    const key = typeMeta({ media_type: k.media_type, subtype: k.subtype }).key;
    const g = ALIASES[key] ?? key;
    total += k.count;
    if (GALLERY_KEYS.has(g)) counts.set(g, (counts.get(g) ?? 0) + k.count);
    else other += k.count;
  }
  return { counts, other, total };
}

export function Gallery({ kinds }: { kinds: KindCount[] }) {
  const { counts, total } = useMemo(() => galleryCounts(kinds), [kinds]);
  const lit = useMemo(() => new Set(counts.keys()), [counts]);
  const litKey = [...lit].sort().join(",");
  const containerRef = useRef<HTMLDivElement>(null);
  const [labels, setLabels] = useState<LabelPlacement[]>([]);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let handle: { dispose(): void } | undefined;
    import("../lib/gallery/scene").then(({ createGallery }) => {
      if (cancelled || !container) return;
      handle = createGallery(container, setLabels, { lit: new Set(litKey ? litKey.split(",") : []), onSelect: setSelected, background: surfaceColor() });
    });
    return () => {
      cancelled = true;
      handle?.dispose();
    };
  }, [litKey]);

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selected]);

  const summary =
    lit.size === 0
      ? "Nothing saved yet. Open any kind to see what it holds."
      : `${plural(lit.size, "kind")} saved, ${plural(total, "thing")} in all. The dimmed ones are kinds you haven't saved yet; open one to see what it holds.`;
  const at = labels.find((l) => l.key === selected);
  const ordered = [...counts.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <div>
      <p className="body-medium muted">{summary}</p>
      <div className="relative mt-4 h-[62vh] min-h-[360px] w-full overflow-hidden expanded:h-[calc(100vh-var(--band-h)-96px)] expanded:min-h-[480px]">
        <div ref={containerRef} className="absolute inset-0" />
        {labels.filter((l) => l.visible).map((l) => {
          const n = counts.get(l.key);
          const name = KINDS[l.key]?.plural ?? l.label;
          return n ? (
            <div key={l.key} className="pointer-events-none absolute flex flex-col items-start" style={{ left: l.x + 14, top: l.y, transform: "translateY(-100%)" }}>
              <span className="kind accent">{name}</span>
              <span className="title-serif text-[26px] leading-none">{n}</span>
            </div>
          ) : (
            <span key={l.key} className={`pointer-events-none absolute hidden whitespace-nowrap text-[12px] muted compact:block ${l.hovered ? "!text-on-surface" : ""}`} style={{ left: l.x, top: l.y, transform: "translate(-50%, -100%)" }}>
              {name}
            </span>
          );
        })}
        {selected && at && <KindCard kind={selected} count={counts.get(selected) ?? 0} x={at.x} y={at.y} onClose={() => setSelected(null)} />}
      </div>
      {ordered.length > 0 && (
        <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 expanded:hidden">
          {ordered.map(([k, n]) => (
            <li key={k} className="flex flex-col gap-1">
              <span className="kind accent">{KINDS[k]?.plural ?? k}</span>
              <span className="title-serif text-[26px] leading-none">{n}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function KindCard({ kind, count, x, y, onClose }: { kind: string; count: number; x: number; y: number; onClose: () => void }) {
  const info = KINDS[kind];
  const name = info?.plural ?? kind;
  return (
    <div className="kind-card absolute z-10 w-[min(280px,80vw)]" style={{ left: `clamp(8px, ${x - 140}px, calc(100% - min(288px, 82vw)))`, top: Math.max(8, y + 8) }} role="dialog" aria-label={name}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 grow">
          <p className="kind">{count ? `${plural(count, "thing")} saved` : "Not saved yet"}</p>
          <p className="title-serif mt-1 text-[22px] leading-tight">{name}</p>
        </div>
        <button type="button" className="btn btn-icon -mr-2 -mt-2" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </div>
      <p className="body-medium mt-2">{info?.about}</p>
      <p className="mt-3 label-large">
        {count ? (
          <Link to="/collections" className="text-primary">Your collections</Link>
        ) : SUPPORTED.has(kind) ? (
          <Link to="/add" className="text-primary">Save your first</Link>
        ) : (
          <span className="muted">Menagerie will learn to save these.</span>
        )}
      </p>
    </div>
  );
}
