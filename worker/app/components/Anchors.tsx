import { useState } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useAction } from "../lib/action";
import { aggregateSources, ratingScale, siteOf, type Anchor } from "../lib/sources";
import { usePlaceholder } from "../lib/placeholder";
import { entityWrite } from "../server/entities";
import { collectionWrite } from "../server/collections";
import type { Entity } from "../lib/types";
import { Icon } from "./Icon";
import { useContextMenu } from "./ContextMenu";

// Links (plans/50, plans/55): the pages that define a thing and supply its
// data, each drawn the way Messages draws a link: the picture across the top,
// then a band with the title and the site with its icon. A link no known
// source recognizes is marked Unrecognized until one does (plans/56). Above them, one view gathered from
// all of them: the best description, every rating on its own scale, and the
// facts, each saying which source it came from.

interface Read {
  anchors: Anchor[];
  syncing: boolean;
}

/** The thing's links, read on their own: the list's copy of a thing doesn't carry them. Links read for the first time come back a few seconds later. */
export const anchorsQuery = (id: string) =>
  queryOptions({
    queryKey: ["entity", id, "anchors"],
    queryFn: async (): Promise<Read> => {
      const res = await fetch(`/api/entities/${id}/anchors`, { credentials: "same-origin" });
      if (!res.ok) return { anchors: [], syncing: false };
      return (await res.json()) as Read;
    },
    staleTime: 60_000,
    refetchInterval: (q) => (q.state.data?.syncing && q.state.dataUpdateCount < 4 ? 4000 : false),
  });

export function useAnchors(e: Entity) {
  return useQuery({ ...anchorsQuery(e.id), placeholderData: e.anchors?.length ? { anchors: e.anchors, syncing: false } : undefined });
}

const stars = (r: number, scale: number) => (scale === 10 ? `${r.toFixed(1)}/10` : `${r.toFixed(1)}★`);

/** The widest and tallest a card's picture gets: the link shape (1.91:1) and portrait (4:5). */
const RATIO_MAX = 1.91;
const RATIO_MIN = 0.8;

/** The picture's shape in the card: its own ratio, held between portrait and the link shape, cropped past either; a grid whole at its own shape. Without a known size it starts at the link shape until the picture loads. */
function shapeOf(a: Anchor, measured?: number | null): { className: string; ratio: string } {
  const known = a.image_width && a.image_height ? a.image_width / a.image_height : null;
  const r = known ?? measured ?? null;
  if (a.image_grid) return { className: "lp-media whole", ratio: r ? String(r) : "1 / 1" };
  if (r === null) return { className: "lp-media", ratio: `${RATIO_MAX} / 1` };
  const clamped = Math.min(RATIO_MAX, Math.max(RATIO_MIN, r));
  return { className: clamped < 1 ? "lp-media tall" : "lp-media", ratio: String(Math.round(clamped * 1000) / 1000) };
}

/**
 * Choosing a link's picture for one item (plans/65): the link in use, and a way to choose or reset it.
 * Given only to a collection's admin, on a link with a picture.
 */
export interface PicturePick {
  chosen: boolean;
  onChoose: () => void;
  onReset: () => void;
  busy?: boolean;
}

/** One link as Messages shows it. */
export function LinkCard({ anchor: a, onRemove, busy, pick }: { anchor: Anchor; onRemove?: () => void; busy?: boolean; pick?: PicturePick }) {
  const [broken, setBroken] = useState(false);
  const [noIcon, setNoIcon] = useState(false);
  // A picture with no stored size takes its shape from the pixels once they arrive.
  const [measured, setMeasured] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const placeholder = usePlaceholder(a.image_hash);
  const site = siteOf(a);
  // A picture that fails keeps its blurred thumbnail when it has one (plans/64); without one the card goes text-only.
  const picture = a.image_url && (!broken || a.image_hash);
  const shape = shapeOf(a, measured);
  // A long press, or a right click, on the card holds its actions (plans/65): the picture choice first.
  const menu = useContextMenu(() => [
    ...(pick ? [pick.chosen
      ? { label: "Use the automatic picture", icon: "image" as const, disabled: pick.busy, onSelect: pick.onReset }
      : { label: "Use as this item's picture", icon: "image" as const, disabled: pick.busy, onSelect: pick.onChoose }, "separator" as const] : []),
    { label: "Open link", icon: "open" as const, onSelect: () => void window.open(a.url, "_blank", "noopener,noreferrer") },
    { label: "Copy link", icon: "link" as const, onSelect: () => void navigator.clipboard?.writeText(a.url) },
    ...(onRemove ? ["separator" as const, { label: "Remove link", icon: "close" as const, danger: true, disabled: busy, onSelect: onRemove }] : []),
  ]);
  return (
    <li className="anchor-card" {...menu}>
      <a className="link-preview imsg" href={a.url} target="_blank" rel="noopener noreferrer" title={a.url}>
        {picture && (
          <span className={`${shape.className}${a.image_hash ? " has-placeholder" : ""}`} style={{ aspectRatio: shape.ratio, ...placeholder }}>
            {!broken && <img className={a.image_hash && !loaded ? "is-loading" : undefined} src={a.image_url!} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} onLoad={(ev) => { const i = ev.currentTarget; setLoaded(true); if (i.naturalWidth && i.naturalHeight) setMeasured(i.naturalWidth / i.naturalHeight); }} />}
          </span>
        )}
        <span className="lp-band">
          <span className="lp-text">
            <span className="lp-title">{a.title ?? site}</span>
            <span className="lp-domain">{a.favicon_url && !noIcon && <img className="lp-favicon" src={a.favicon_url} alt="" width={16} height={16} loading="lazy" referrerPolicy="no-referrer" onError={() => setNoIcon(true)} />}<span className="lp-domain-text">{[site, a.rating != null ? `${stars(a.rating, ratingScale(a))}${a.rating_count ? ` (${a.rating_count.toLocaleString()})` : ""}` : null].filter(Boolean).join(" · ")}</span>{a.canonical === false && <span className="lp-mark" title="No known source recognizes this link yet">Unrecognized</span>}</span>
          </span>
          {!picture && <span className="lp-icon" aria-hidden="true"><Icon name="link" /></span>}
        </span>
      </a>
      {pick?.chosen && <span className="anchor-pick-mark label-medium"><Icon name="check" />This item's picture</span>}
      {onRemove && (
        <button type="button" className="anchor-remove btn btn-icon" aria-label={`Remove ${site}`} title="Remove this link" disabled={busy} onClick={onRemove}>
          <Icon name="close" />
        </button>
      )}
    </li>
  );
}

/** The view gathered from every source, each part with where it came from. Nothing when the sources say nothing past their titles. */
function Gathered({ entity, anchors }: { entity: Entity; anchors: Anchor[] }) {
  const s = aggregateSources(entity, anchors);
  const [open, setOpen] = useState(false);
  if (!s.about && s.ratings.length === 0 && s.facts.length === 0) return null;
  return (
    <section className="sources flex max-w-[720px] flex-col gap-3" aria-label="From its sources">
      {s.about && (
        <p className={`about body-large measure${open ? " open" : ""}`} onClick={() => setOpen(true)}>
          {s.about.text}{" "}
          <a className="source-credit" href={s.about.url} target="_blank" rel="noopener noreferrer">{s.about.site}</a>
        </p>
      )}
      {s.ratings.length > 0 && (
        <ul className="source-ratings" aria-label="Ratings">
          {s.ratings.map((r) => (
            <li key={r.url}>
              <a href={r.url} target="_blank" rel="noopener noreferrer">
                <span className="title-medium tabular">{stars(r.rating, r.scale)}</span>
                <span className="label-medium muted">{r.site}{r.count ? ` · ${r.count.toLocaleString()}` : ""}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {s.facts.length > 0 && (
        <dl className="source-facts">
          {s.facts.map((f) => (
            <div key={f.label}>
              <dt className="label-medium muted">{f.label}</dt>
              <dd className="body-medium">
                {f.href ? <a href={f.href} target={f.href.startsWith("tel:") ? undefined : "_blank"} rel="noopener noreferrer">{f.value}</a> : f.value}
                {f.site && <span className="label-small muted"> · {f.site}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** The item the Links tab is shown for, when its collection's admin may choose its picture (plans/65). */
export interface PictureHere {
  collectionId: string;
  itemId: string;
  /** The link in use for the item's picture, or null for the thing's own. */
  link: string | null;
}

/** The Links tab: the gathered view, each link as a card, and for someone signed in, a way to add one. */
export function Links({ entity: e, signedIn, here }: { entity: Entity; signedIn: boolean; here?: PictureHere | null }) {
  const read = useAnchors(e);
  const anchors = read.data?.anchors ?? [];
  const [adding, setAdding] = useState(false);
  // A link added closes the field; the anchors come back with its card.
  const act = useAction(entityWrite, { extra: { entity_id: e.id }, scope: "items", onDone: (r) => r?.message === "Added" && setAdding(false) });
  const waiting = Boolean(read.data?.syncing);
  // An admin picks the link whose picture stands for the item in this collection (plans/65).
  const pictureAct = useAction(collectionWrite, { extra: { collection_id: here?.collectionId ?? "" }, scope: "items" });
  const pickFor = (a: Anchor): PicturePick | undefined =>
    here && a.image_url
      ? { chosen: here.link === a.url, busy: pictureAct.busy, onChoose: () => void pictureAct.submit({ intent: "item_link", item_id: here.itemId, url: a.url }), onReset: () => void pictureAct.submit({ intent: "item_link", item_id: here.itemId, url: "" }) }
      : undefined;
  return (
    <div className="flex flex-col gap-5">
      <Gathered entity={e} anchors={anchors} />
      {anchors.length > 0 && (
        <ul className="anchor-grid" aria-label="Links">
          {anchors.map((a) => (
            <LinkCard key={a.url} anchor={a} busy={act.busy} pick={pickFor(a)} onRemove={a.removable ? () => void act.submit({ intent: "remove_anchor", url: a.url }) : undefined} />
          ))}
        </ul>
      )}
      {waiting && <p className="body-small muted" aria-live="polite">Reading its links…</p>}
      {signedIn &&
        (adding ? (
          <act.Form className="flex max-w-xl items-start gap-2">
            <input type="hidden" name="intent" value="add_anchor" />
            <input className="field" name="url" type="url" required autoFocus autoComplete="off" placeholder="Paste a link" aria-label="Add a link" />
            <button className="btn btn-tonal" type="submit" disabled={act.busy}>{act.busy ? "Adding…" : "Add"}</button>
            <button className="btn btn-text" type="button" onClick={() => setAdding(false)}>Cancel</button>
          </act.Form>
        ) : (
          <div><button type="button" className="btn btn-text btn-sm" onClick={() => setAdding(true)}><Icon name="link" />Add a link</button></div>
        ))}
      {act.error && <p className="body-small text-error">{act.error}</p>}
      {pictureAct.error && <p className="body-small text-error">{pictureAct.error}</p>}
    </div>
  );
}
