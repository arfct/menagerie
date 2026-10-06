import { useState } from "react";
import { useSearch } from "@tanstack/react-router";
import { useAction } from "../lib/action";
import { Link } from "../lib/nav";
import { collectionWrite } from "../server/collections";
import { entityWrite } from "../server/entities";
import type { Draft } from "@menagerie/renderers/index";
import { LikeButton, Thread } from "./Comments";
import { Icon } from "./Icon";
import { Menu, MenuItem } from "./Menu";
import { canRender, Renderer } from "./Renderer";
import { hostOf, timeAgo } from "../lib/format";
import { STATUS_LABEL, statusesFor, typeLabel, type CollectionSummary, type Entity, type Item, type Role, type Status } from "../lib/types";
import { useRoot } from "../lib/session";

// The item, the same in the side sheet and on /e/{id} (plans/09, Item): the
// renderer first, then the note, the status, provenance,
// the source link, and export. Writes go to /e/{id}'s action, or to the
// collection's action for a note on a membership. When the type's renderer
// edits and the viewer may edit the collection, Edit opens it in place and
// Save puts the changed thing in the item's place (plans/13, Edit).

export interface EntityDetailProps {
  entity: Entity;
  status: Status | null;
  editable: CollectionSummary[];
  item?: Item | null;
  /** The collection the item is in, for its note, tags, and edits; none on a thing shown on its own. */
  collectionId?: string;
  /** The collection's address, for links out of the dialog. */
  basePath?: string;
  /** The viewer's role in that collection, which decides whether they may comment and like. */
  role?: Role;
  token?: string | null;
  canEditNote?: boolean;
  signedIn: boolean;
  frameHeight?: number;
  onRemove?: () => void;
}

export function EntityDetail({ entity: e, status, editable, item, collectionId, basePath, role, token, canEditNote, signedIn, frameHeight = 320, onRemove }: EntityDetailProps) {
  const root = useRoot();
  const entityAct = useAction(entityWrite, { extra: { entity_id: e.id }, scope: "status" });
  const collectionAct = useAction(collectionWrite, { extra: { collection_id: collectionId ?? "" }, scope: "items" });
  const [editingNote, setEditingNote] = useState(false);
  // "Edit" from a context menu arrives as ?edit=1.
  const search = useSearch({ strict: false }) as { edit?: string };
  const [editing, setEditing] = useState(() => search.edit === "1" && Boolean(canEditNote && item && collectionId && canRender(e, "edit")));
  const [draft, setDraft] = useState<Draft | null>(null);
  const canEditThing = Boolean(canEditNote && item && collectionId && canRender(e, "edit"));
  const replacing = collectionAct.busy;
  const saveDraft = () => {
    if (!draft || !item) return;
    void collectionAct.submit({ intent: "replace", item_id: item.id, media_type: e.media_type, subtype: e.subtype ?? "", body: draft.body, title: draft.title ?? "", return_to: `${basePath}/e/` });
  };
  const source = e.aliases?.find((a) => /^https?:\/\//.test(a)) ?? null;
  const pendingStatus = entityAct.formData?.get("status");
  const canComment = Boolean(signedIn && role && role !== "view");
  const current = (pendingStatus !== undefined && pendingStatus !== null ? (pendingStatus === "" ? null : (pendingStatus as Status)) : status) ?? null;
  const note = item?.note ?? null;

  return (
    <div className="flex flex-col gap-5">
      {editing ? (
        <section className="flex flex-col gap-3">
          <Renderer entity={e} body={e.body} mode="edit" className="bare" onMessage={(m) => { if (m.draft) setDraft(m.draft); }} />
          {collectionAct.error && <p className="body-medium text-error">{collectionAct.error}</p>}
          <div className="flex items-center gap-2">
            {draft?.title && <span className="body-medium muted truncate">{draft.title}</span>}
            <span className="grow" />
            <button type="button" className="btn btn-text" onClick={() => { setEditing(false); setDraft(null); }} disabled={replacing}>Cancel</button>
            <button type="button" className="btn btn-filled btn-sm" onClick={saveDraft} disabled={!draft || replacing}>{replacing ? "Saving…" : "Save"}</button>
          </div>
        </section>
      ) : (
        root?.renderOrigin && <Renderer entity={e} body={e.body} height={frameHeight} />
      )}

      {(note || canEditNote) && (
        <section>
          {editingNote ? (
            <collectionAct.Form className="flex flex-col gap-2" onSubmit={() => setEditingNote(false)}>
              <input type="hidden" name="intent" value="note" />
              <input type="hidden" name="item_id" value={item?.id} />
              <textarea className="field margin-note !text-[19px]" name="note" defaultValue={note ?? ""} rows={3} maxLength={5000} placeholder="A note on this item" autoFocus />
              <div className="flex justify-end gap-2">
                <button type="button" className="btn btn-text" onClick={() => setEditingNote(false)}>Cancel</button>
                <button type="submit" className="btn btn-filled btn-sm">Save</button>
              </div>
            </collectionAct.Form>
          ) : note ? (
            <p className="margin-note large measure whitespace-pre-wrap">{note}{canEditNote && <button type="button" className="btn btn-text btn-sm ml-2 align-middle" onClick={() => setEditingNote(true)}>Edit</button>}</p>
          ) : (
            <button type="button" className="btn btn-outlined btn-sm" onClick={() => setEditingNote(true)}><Icon name="edit" />Add a note</button>
          )}
        </section>
      )}

      {item && ((item.tags ?? []).length > 0 || canEditNote) && (
        <ItemTags tags={item.tags ?? []} itemId={item.id} collectionId={collectionId} basePath={basePath} canEdit={Boolean(canEditNote && collectionId)} />
      )}

      {/* The item's thread, in the margin voice (plans/22), with a like on the item itself. */}
      {item && collectionId && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <h3 className="label-medium muted">Comments</h3>
            <span className="grow" />
            <LikeButton collectionId={collectionId} itemId={item.id} likes={item.likes ?? 0} liked={Boolean(item.liked)} canLike={canComment} />
          </div>
          <Thread collectionId={collectionId} itemId={item.id} token={token} canComment={canComment} admin={role === "admin"} viewerId={root.me?.id ?? null} />
        </section>
      )}

      {signedIn ? (
        <section className="flex flex-wrap items-center gap-2">
          <div className="segmented" role="group" aria-label="Status">
            {statusesFor(e).map((s) => (
              <entityAct.Form key={s}>
                <input type="hidden" name="intent" value="status" />
                <input type="hidden" name="status" value={current === s ? "" : s} />
                <button type="submit" aria-pressed={current === s}>{current === s && <Icon name="check" />}{STATUS_LABEL[s]}</button>
              </entityAct.Form>
            ))}
          </div>
          <AddToListButton entityId={e.id} editable={editable} />
        </section>
      ) : (
        <Link to={`/login?next=/e/${e.id}`} className="btn btn-tonal self-start">Sign in to save</Link>
      )}

      <section className="flex flex-col gap-1">
        <p className="label-medium muted">{typeLabel(e)}{source ? ` · ${hostOf(source)}` : ""} · stored {timeAgo(e.created_at)}</p>
      </section>

      <section className="flex flex-wrap gap-2">
        {source && <a className="btn btn-tonal btn-sm" href={source} target="_blank" rel="noopener noreferrer"><Icon name="open" />Open source</a>}
        {canEditThing && !editing && <button type="button" className="btn btn-tonal btn-sm" onClick={() => setEditing(true)}><Icon name="edit" />Edit</button>}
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
  const act = useAction(entityWrite, { extra: { entity_id: entityId }, scope: "items" });
  if (editable.length === 0) return null;
  return (
    <Menu trigger={<Icon name="add" />} label="Add to a collection">
      {editable.map((c) => (
        <act.Form key={c.id}>
          <input type="hidden" name="intent" value="add" />
          <input type="hidden" name="collection_id" value={c.id} />
          <MenuItem icon="bookmarks" type="submit">{c.title}</MenuItem>
        </act.Form>
      ))}
    </Menu>
  );
}

/** An item's tags (plans/20): each one filters its collection; whoever can edit the item can change them. */
function ItemTags({ tags, itemId, collectionId, basePath, canEdit }: { tags: string[]; itemId: string; collectionId?: string; basePath?: string; canEdit: boolean }) {
  const act = useAction(collectionWrite, { extra: { collection_id: collectionId ?? "" }, scope: "items" });
  const [editing, setEditing] = useState(false);
  const pending = act.formData?.get("tags");
  const shown = typeof pending === "string" ? pending.split(",").map((t) => t.trim().replace(/^#+/, "").toLowerCase().replace(/\s+/g, "-")).filter(Boolean) : tags;
  if (editing) {
    return (
      <act.Form className="flex flex-col gap-2" onSubmit={() => setEditing(false)}>
        <input type="hidden" name="intent" value="tags" />
        <input type="hidden" name="item_id" value={itemId} />
        <label className="field-label" htmlFor={`tags-${itemId}`}>Tags, separated by commas</label>
        <input id={`tags-${itemId}`} className="field" name="tags" defaultValue={tags.join(", ")} placeholder="fantasy, to read, italy" autoFocus autoComplete="off" />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-text" onClick={() => setEditing(false)}>Cancel</button>
          <button type="submit" className="btn btn-filled btn-sm">Save</button>
        </div>
      </act.Form>
    );
  }
  return (
    <section className="flex flex-wrap items-center gap-2" aria-label="Tags">
      {shown.map((t) => <Link key={t} to={`${basePath ?? ""}?tag=${encodeURIComponent(t)}`} className="chip">#{t}</Link>)}
      {canEdit && <button type="button" className="btn btn-text btn-sm" onClick={() => setEditing(true)}><Icon name="tag" />{shown.length ? "Edit tags" : "Add tags"}</button>}
    </section>
  );
}
