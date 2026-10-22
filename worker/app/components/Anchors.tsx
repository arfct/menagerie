import { useState } from "react";
import { useAction } from "../lib/action";
import { entityWrite } from "../server/entities";
import type { Entity } from "../lib/types";
import { Icon } from "./Icon";

// Links (plans/50): the links that define a thing and supply its data,
// each drawn the way iOS draws a link preview (the share sheet's card): the
// picture, the title, the description, and the site, linked to the source.
// They show where the thing's picture and words came from, as the source's.

type Anchor = NonNullable<Entity["anchors"]>[number];

const ratingOf = (a: Anchor) => (a.rating != null ? `${a.rating.toFixed(1)}★${a.rating_count ? ` (${a.rating_count.toLocaleString()})` : ""}` : null);

function AnchorCard({ anchor: a, onRemove, busy }: { anchor: Anchor; onRemove?: () => void; busy: boolean }) {
  const [broken, setBroken] = useState(false);
  const site = a.site_name && a.site_name.toLowerCase() !== a.domain ? a.site_name : a.domain;
  return (
    <li className="anchor-card">
      <a className="link-preview link-preview-button" href={a.url} target="_blank" rel="noopener noreferrer" title={a.url}>
        {/* The whole picture at its own shape, not cropped to a link preview's 1.91:1; a 2x2 matrix (Google's composite) keeps its four tiles intact. */}
        {a.image_url && !broken && (
          <img
            src={a.image_url}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            className={a.image_grid ? "anchor-matrix" : undefined}
            style={a.image_width && a.image_height ? { aspectRatio: `${a.image_width} / ${a.image_height}` } : undefined}
            onError={() => setBroken(true)}
          />
        )}
        <span className="lp-text">
          <span className="lp-title">{a.title ?? site}</span>
          {a.description && <span className="lp-desc">{a.description}</span>}
          <span className="lp-domain"><span className="lp-domain-text">{[site, ratingOf(a)].filter(Boolean).join(" · ")}</span></span>
        </span>
      </a>
      {onRemove && (
        <button type="button" className="anchor-remove btn btn-icon" aria-label={`Remove ${site}`} title="Remove this link" disabled={busy} onClick={onRemove}>
          <Icon name="close" />
        </button>
      )}
    </li>
  );
}

/** The thing's links, and for someone signed in, a way to add one. */
export function Anchors({ entity: e, signedIn }: { entity: Entity; signedIn: boolean }) {
  const anchors = e.anchors ?? [];
  const [adding, setAdding] = useState(false);
  // A link added closes the field; the page's data comes back with its card.
  const act = useAction(entityWrite, { extra: { entity_id: e.id }, scope: "items", onDone: (r) => r?.message === "Added" && setAdding(false) });
  if (anchors.length === 0 && !signedIn) return null;
  return (
    <section className="flex flex-col gap-3" aria-label="Links">
      {anchors.length > 0 && <h2 className="type-label">Links</h2>}
      {anchors.length > 0 && (
        <ul className="anchor-grid">
          {anchors.map((a) => (
            <AnchorCard key={a.url} anchor={a} busy={act.busy} onRemove={a.removable ? () => void act.submit({ intent: "remove_anchor", url: a.url }) : undefined} />
          ))}
        </ul>
      )}
      {signedIn &&
        (adding ? (
          <act.Form className="flex max-w-xl items-start gap-2">
            <input type="hidden" name="intent" value="add_anchor" />
            <input className="field" name="url" type="url" required autoFocus autoComplete="off" placeholder="Paste a Google, Yelp, Wikipedia, IMDb, or Open Library link" aria-label="Add a link" />
            <button className="btn btn-tonal" type="submit" disabled={act.busy}>{act.busy ? "Adding…" : "Add"}</button>
            <button className="btn btn-text" type="button" onClick={() => setAdding(false)}>Cancel</button>
          </act.Form>
        ) : (
          <div><button type="button" className="btn btn-text btn-sm" onClick={() => setAdding(true)}><Icon name="link" />Add a link</button></div>
        ))}
      {act.error && <p className="body-small text-error">{act.error}</p>}
    </section>
  );
}
