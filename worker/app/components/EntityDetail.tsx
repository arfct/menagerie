import { useState } from "react";
import { Link, useFetcher } from "react-router";
import { Icon } from "./Icon";
import { Menu, MenuItem } from "./Menu";
import { Renderer } from "./Renderer";
import { hostOf, timeAgo } from "../lib/format";
import { STATUS_LABEL, statusesFor, typeLabel, type CollectionSummary, type Entity, type Item, type Status } from "../lib/types";
import { collectionPath } from "../lib/urls";
import { useRoot } from "../root";

// The item, the same in the side sheet and on /e/{id} (plans/09, Item): the
// renderer first, then the note, the status, "In your collections," provenance,
// the source link, and export. Writes go to /e/{id}'s action, or to the
// collection's action for a note on a membership.

export interface EntityDetailProps {
  entity: Entity;
  status: Status | null;
  inLists: CollectionSummary[];
  editable: CollectionSummary[];
  item?: Item | null;
  collectionActionPath?: string;
  canEditNote?: boolean;
  signedIn: boolean;
  frameHeight?: number;
  onRemove?: () => void;
}

export function EntityDetail({ entity: e, status, inLists, editable, item, collectionActionPath, canEditNote, signedIn, frameHeight = 320, onRemove }: EntityDetailProps) {
  const root = useRoot();
  const fetcher = useFetcher();
  const noteFetcher = useFetcher();
  const [editingNote, setEditingNote] = useState(false);
  const source = e.aliases?.find((a) => /^https?:\/\//.test(a)) ?? null;
  const pendingStatus = fetcher.formData?.get("status");
  const current = (pendingStatus !== undefined && pendingStatus !== null ? (pendingStatus === "" ? null : (pendingStatus as Status)) : status) ?? null;
  const note = item?.note ?? null;

  return (
    <div className="flex flex-col gap-5">
      {root?.renderOrigin && <Renderer entity={e} body={e.body} height={frameHeight} />}

      {(note || canEditNote) && (
        <section>
          {editingNote ? (
            <noteFetcher.Form method="post" action={collectionActionPath} className="flex flex-col gap-2" onSubmit={() => setEditingNote(false)}>
              <input type="hidden" name="intent" value="note" />
              <input type="hidden" name="item_id" value={item?.id} />
              <textarea className="field margin-note !text-[19px]" name="note" defaultValue={note ?? ""} rows={3} maxLength={5000} placeholder="A note on this item" autoFocus />
              <div className="flex justify-end gap-2">
                <button type="button" className="btn btn-text" onClick={() => setEditingNote(false)}>Cancel</button>
                <button type="submit" className="btn btn-filled btn-sm">Save</button>
              </div>
            </noteFetcher.Form>
          ) : note ? (
            <p className="margin-note large measure whitespace-pre-wrap">{note}{canEditNote && <button type="button" className="btn btn-text btn-sm ml-2 align-middle" onClick={() => setEditingNote(true)}>Edit</button>}</p>
          ) : (
            <button type="button" className="btn btn-outlined btn-sm" onClick={() => setEditingNote(true)}><Icon name="edit" />Add a note</button>
          )}
        </section>
      )}

      {signedIn ? (
        <section className="flex flex-wrap items-center gap-2">
          <div className="segmented" role="group" aria-label="Status">
            {statusesFor(e).map((s) => (
              <fetcher.Form key={s} method="post" action={`/e/${e.id}`}>
                <input type="hidden" name="intent" value="status" />
                <input type="hidden" name="status" value={current === s ? "" : s} />
                <button type="submit" aria-pressed={current === s}>{current === s && <Icon name="check" />}{STATUS_LABEL[s]}</button>
              </fetcher.Form>
            ))}
          </div>
          <AddToListButton entityId={e.id} editable={editable} />
        </section>
      ) : (
        <Link to={`/login?next=/e/${e.id}`} className="btn btn-tonal self-start">Sign in to save</Link>
      )}

      {inLists.length > 0 && (
        <section>
          <h3 className="label-medium muted mb-2">In your collections</h3>
          <div className="chip-row flex-wrap">
            {inLists.map((c) => <Link key={c.id} to={collectionPath(c)} className="chip"><Icon name={c.kind === "saved" ? "bookmark" : "bookmarks"} />{c.title}</Link>)}
          </div>
        </section>
      )}

      <section className="flex flex-col gap-1">
        {item && (
          <p className="label-medium" style={{ color: "var(--md-tertiary)" }}>
            added by <Link to={`/@${item.added_by.handle}`}>@{item.added_by.handle}</Link>{item.via ? ` via ${item.via}` : ""}, {timeAgo(item.created_at)}
          </p>
        )}
        <p className="label-medium muted">{typeLabel(e)}{source ? ` · ${hostOf(source)}` : ""} · stored {timeAgo(e.created_at)}</p>
      </section>

      <section className="flex flex-wrap gap-2">
        {source && <a className="btn btn-tonal btn-sm" href={source} target="_blank" rel="noopener noreferrer"><Icon name="open" />Open source</a>}
        <a className="btn btn-outlined btn-sm" href={`/api/entities/${e.id}/export?format=native`}><Icon name="download" />Export</a>
        <Link to={`/e/${e.id}`} className="btn btn-text btn-sm">Open on its own</Link>
        <span className="grow" />
        {(onRemove || item) && (
          <Menu>
            {onRemove && <MenuItem icon="delete" danger onClick={onRemove}>Remove from this collection</MenuItem>}
          </Menu>
        )}
      </section>
    </div>
  );
}

function AddToListButton({ entityId, editable }: { entityId: string; editable: CollectionSummary[] }) {
  const fetcher = useFetcher();
  if (editable.length === 0) return null;
  return (
    <Menu trigger={<Icon name="add" />} label="Add to a collection">
      {editable.map((c) => (
        <fetcher.Form key={c.id} method="post" action={`/e/${entityId}`}>
          <input type="hidden" name="intent" value="add" />
          <input type="hidden" name="collection_id" value={c.id} />
          <MenuItem icon="bookmarks" type="submit">{c.title}</MenuItem>
        </fetcher.Form>
      ))}
    </Menu>
  );
}
