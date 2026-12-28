import { useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useAction } from "../lib/action";
import { useAwake } from "../lib/awake";
import { Link } from "../lib/nav";
import { collectionWrite } from "../server/collections";
import { entityWrite } from "../server/entities";
import type { Draft } from "@menagerie/renderers/index";
import { Thread } from "./Comments";
import { Heart } from "./Heart";
import { Avatar } from "./Avatar";
import { PageLine } from "./Cards";
import { Icon } from "./Icon";
import { Menu, MenuItem, MenuLink } from "./Menu";
import { PreviewImage } from "./Cover";
import { canRender, DraftDrawing, drawsMap, entryFor, Renderer } from "./Renderer";
import { hostOf, timeAgo } from "../lib/format";
import { markWordsFor, typeLabel, type CollectionSummary, type Entity, type Item, type Marks, type MarkKind, type Person, type Role, type ShareLinks } from "../lib/types";
import { MarkToggles } from "./MarkToggles";
import { SignIn } from "./SignIn";
import { Links, useAnchors } from "./Anchors";
import { useRoot } from "../lib/session";
import { makeFromPath, makesFrom } from "../lib/madeFrom";
import { shareLink } from "../lib/share";
import { entityPath } from "../lib/urls";

// The item, the same in the dialog, full screen, and on /e/{id} (plans/09,
// Item; plans/74): the title, the renderer, then the note and the row of
// actions, and last what is known about it: tags, metadata, who added it,
// provenance, and the bytes. A thing that reads as a document (a recipe)
// opens on its picture, edge to edge, with the renderer straight on the
// neutral background and its links at the foot instead of in a tab.
// Writes go to /e/{id}'s action, or to the collection's action for a note on a membership. When the type's renderer
// edits and the viewer may edit the collection, Edit opens it in place and
// Save puts the changed thing in the item's place (plans/13, Edit).

export interface EntityDetailProps {
  entity: Entity;
  /** The viewer's marks on the thing (plans/25); null signed out. */
  marks: Marks | null;
  /** Friends' marks the viewer may see, on the thing's own page. */
  friends?: { person: Person; kinds: MarkKind[] }[];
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
  /** The dialog shows the item's menu in its own header (ItemOverlay); elsewhere it ends the provenance line. */
  menuInHeader?: boolean;
  /** The item's address to send to someone (lib/share.ts); no Share button without one. */
  shareUrl?: string | null;
  /** Without a shareUrl, the item's address in each collection that would open for the person it is sent to; Share names the collection, or asks which. */
  shareIn?: ShareLinks["collections"];
  /** The title's level: 1 where the thing is the page (full screen, /e/{id}), 2 in the dialog over a collection. */
  level?: 1 | 2;
  /** More for the last line, after the bytes (the ephemeral link on /e/{id}). */
  facts?: ReactNode;
}

/** Types that read as a document (plans/74): their picture leads, edge to edge, and the renderer sits on the page's background with no card. */
const DOCUMENT_TYPES = new Set(["Recipe"]);
export function readsAsDocument(e: Pick<Entity, "media_type" | "subtype">): boolean {
  return e.media_type === "application/ld+json" && DOCUMENT_TYPES.has(e.subtype ?? "");
}

/** Sends the item's address through the share sheet (Messages among its targets), or copies it where there is no sheet. */
function useShare(title: string) {
  const [copied, setCopied] = useState(false);
  const send = async (url: string) => {
    if ((await shareLink(url, title)) !== "copied") return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return { copied, send };
}

function ShareButton({ url, title, within }: { url: string; title: string; /** The collection the address is in, named because the link opens all of it. */ within?: string }) {
  const { copied, send } = useShare(title);
  return (
    <button type="button" className="btn item-action" title={copied ? "Link copied" : within ? `Send a link to this in ${within}. It opens the whole collection.` : "Send a link to this"} onClick={() => void send(url)}>
      <Icon name={copied ? "check" : "share"} />{copied ? "Copied" : within ? `Share in ${within}` : "Share"}
    </button>
  );
}

/** Share for a thing that opens only in a collection (plans/69): straight to the one there is, or a menu of them. */
function ShareInButton({ places, title }: { places: ShareLinks["collections"]; title: string }) {
  const { copied, send } = useShare(title);
  if (places.length === 1) return <ShareButton url={places[0]!.url} title={title} within={places[0]!.title} />;
  return (
    <Menu align="start" label="Share in a collection" triggerClassName="btn item-action" trigger={<><Icon name={copied ? "check" : "share"} />{copied ? "Copied" : "Share in…"}</>}>
      {places.map((p) => <MenuItem key={p.id} icon="collections" onClick={() => void send(p.url)}>{p.title}</MenuItem>)}
    </Menu>
  );
}

/** What the item's menu holds (plans/09, Item): opening it alone or at its source, exporting it, and removing it. */
export function EntityMenuItems({ entity: e, onRemove, standalone = true }: { entity: Entity; onRemove?: () => void; standalone?: boolean }): ReactNode {
  const source = e.aliases?.find((a) => /^https?:\/\//.test(a)) ?? null;
  return (
    <>
      {standalone && <MenuLink icon="open" to={entityPath(e)}>Open on its own</MenuLink>}
      {source && <MenuLink icon="link" href={source}>Open source</MenuLink>}
      <MenuLink icon="download" href={`/api/entities/${e.id}/export?format=native`}>Export</MenuLink>
      {entryFor(e).text && <MenuLink icon="text" href={`/api/entities/${e.id}/export?format=text`}>Export as text</MenuLink>}
      {makesFrom(e).map((m) => <MenuLink key={m.type} icon="add" to={makeFromPath(m, e.id)}>{m.label}</MenuLink>)}
      {onRemove && <MenuItem icon="delete" danger onClick={onRemove}>Remove from this collection</MenuItem>}
    </>
  );
}

/** The provenance line, for the second line under the title: "Recipe · example.com · stored 2 hours ago". */
export function provenanceOf(e: Pick<Entity, "media_type" | "subtype" | "aliases" | "created_at"> & Partial<Pick<Entity, "page">>): string {
  // A thing with a canonical page is on that page's site (plans/38); else the first web address it carries.
  const source = e.page?.url ?? e.aliases?.find((a) => /^https?:\/\//.test(a)) ?? null;
  return `${typeLabel(e)}${source ? ` · ${hostOf(source)}` : ""} · stored ${timeAgo(e.created_at)}`;
}

export function EntityDetail({ entity: e, marks, friends, editable, item, collectionId, basePath, role, token, canEditNote, signedIn, frameHeight = 320, onRemove, menuInHeader = false, shareUrl = null, shareIn = [], level = 2, facts }: EntityDetailProps) {
  const root = useRoot();
  const collectionAct = useAction(collectionWrite, { extra: { collection_id: collectionId ?? "" }, scope: "items" });
  const [editingNote, setEditingNote] = useState(false);
  const [editingTags, setEditingTags] = useState(false);
  const [editingMetadata, setEditingMetadata] = useState(false);
  const [editingSource, setEditingSource] = useState(false);
  const [editingPicture, setEditingPicture] = useState(false);
  // "Edit" from a context menu arrives as ?edit=1.
  const search = useSearch({ strict: false }) as { edit?: string; tab?: string };
  const [editing, setEditing] = useState(() => search.edit === "1" && Boolean(canEditNote && item && collectionId && canRender(e, "edit")));
  const [draft, setDraft] = useState<Draft | null>(null);
  // A thing used with the hands busy asks for the screen to stay on while it is open (plans/27).
  const [awakeFor, setAwakeFor] = useState<string | null>(null);
  useAwake(awakeFor === e.id && !editing);
  const canEditThing = Boolean(canEditNote && item && collectionId && canRender(e, "edit"));
  const replacing = collectionAct.busy;
  const saveDraft = () => {
    if (!draft || !item) return;
    void collectionAct.submit({ intent: "replace", item_id: item.id, media_type: e.media_type, subtype: e.subtype ?? "", body: draft.body, title: draft.title ?? "", return_to: `${basePath}/e/` });
  };
  const canComment = Boolean(signedIn && role && role !== "view");
  // Saving a thing found in someone else's item credits them (plans/37).
  const fromItemId = item && root.me && item.added_by.id !== root.me.id ? item.id : null;
  const note = item?.note ?? null;
  // The thread opens on its own when there is talk; the comment button opens it and puts the caret in it.
  const [threadOpen, setThreadOpen] = useState(() => (item?.comment_count ?? 0) > 0);
  const [commentCount, setCommentCount] = useState<number | null>(null);
  const comments = commentCount ?? item?.comment_count ?? 0;
  const openThread = () => {
    setThreadOpen(true);
    requestAnimationFrame(() => document.getElementById(`thread-${item?.id}`)?.querySelector("textarea")?.focus());
  };

  // Details and Links (plans/55): the thing and what you can do with it, and the pages it comes from, as their link previews.
  const links = useAnchors(e);
  const linkCount = links.data?.anchors.length ?? 0;
  // The tab is in the address (?tab=links, plans/67), replaced so Back still leaves the thing, and a reload comes back to it.
  const navigate = useNavigate();
  const tab: "details" | "links" = search.tab === "links" ? "links" : "details";
  const setTab = (t: "details" | "links") => void navigate({ search: (prev: Record<string, unknown>) => ({ ...prev, tab: t === "links" ? "links" : undefined }), replace: true, resetScroll: false } as never);
  const showTabs = !editing && (signedIn || linkCount > 0);
  // A collection's admin chooses which link's picture stands for the item there (plans/65).
  const here = item && collectionId && role === "admin" ? { collectionId, itemId: item.id, link: item.link ?? null } : null;
  const columns = !editing && drawsMap(e);
  const doc = !editing && !columns && readsAsDocument(e);
  // The item's own picture in this collection wins over the thing's (plans/65).
  const picture = item?.image ? { src: item.image, hash: null } : e.preview_url ? { src: e.preview_url, hash: e.preview_hash ?? null } : null;
  const Heading = level === 1 ? "h1" : "h2";
  const head = (
    <>
      {doc && picture && <PreviewImage src={picture.src} hash={picture.hash} className="detail-hero" />}
      <Heading className={`detail-title ${level === 1 ? "headline-medium" : "title-large"}`}>{e.title ?? typeLabel(e)}</Heading>
    </>
  );

  const tabs = showTabs && (
    <div className="detail-tabs" role="tablist" aria-label="Item">
          <button type="button" role="tab" id={`tab-details-${e.id}`} aria-selected={tab === "details"} aria-controls={`panel-${e.id}`} onClick={() => setTab("details")}>Details</button>
          <button type="button" role="tab" id={`tab-links-${e.id}`} aria-selected={tab === "links"} aria-controls={`panel-${e.id}`} onClick={() => setTab("links")}>
            Links{linkCount > 0 && <span className="tab-count">{linkCount}</span>}
          </button>
        </div>
  );
  const view = editing ? (
        <section className="flex flex-col gap-3">
          <Renderer entity={e} body={e.body} mode="edit" className="bare" onMessage={(m) => { if (m.draft) setDraft(m.draft); }} />
          <DraftDrawing entity={e} draft={draft} height={frameHeight} />
          {collectionAct.error && <p className="body-medium text-error">{collectionAct.error}</p>}
          <div className="flex items-center gap-2">
            {draft?.title && <span className="body-medium muted truncate">{draft.title}</span>}
            <span className="grow" />
            <button type="button" className="btn btn-text" onClick={() => { setEditing(false); setDraft(null); }} disabled={replacing}>Cancel</button>
            <button type="button" className="btn btn-filled btn-sm" onClick={saveDraft} disabled={!draft || replacing}>{replacing ? "Saving…" : "Save"}</button>
          </div>
        </section>
      ) : (
        root?.renderOrigin && <Renderer entity={e} body={e.body} className={doc ? "bare" : ""} height={columns ? "var(--detail-map-h)" : doc ? "auto" : frameHeight} maker={item?.made_by ?? null} hearts={item && collectionId && item.parts ? { collectionId, itemId: item.id, parts: item.parts, canReact: canComment } : undefined} onMessage={(m) => { if (m.awake) setAwakeFor(e.id); }} />
      );
  const details = (
    <>
      {/* The note and the tags as they stand: content, above the row. */}
      {note && !editingNote && (
        <section>
          <p className="margin-note large measure whitespace-pre-wrap">{note}{canEditNote && <button type="button" className="btn btn-text btn-sm ml-2 align-middle" onClick={() => setEditingNote(true)}>Edit</button>}</p>
        </section>
      )}
      {/* One row for everything you can do with the thing (plans/09, 22, 25): the like, the thread, the note, the tags, where to add it, and an edit, then your marks at the right. Each opens its controls below the row. */}
      <section className="detail-actions flex flex-wrap items-center gap-1" aria-label="Actions">
        {item && collectionId && (
          <>
            <Heart collectionId={collectionId} target={{ item: item.id }} reactions={item.reactions} canReact={canComment} />
            <button type="button" className="btn item-action" aria-expanded={threadOpen} aria-label={comments > 0 ? `${comments} ${comments === 1 ? "comment" : "comments"}` : "Comment"} onClick={() => (threadOpen && comments === 0 ? setThreadOpen(false) : openThread())}>
              <Icon name="comment" />{comments > 0 ? comments : "Comment"}
            </button>
          </>
        )}
        {shareUrl ? <ShareButton url={shareUrl} title={e.title ?? typeLabel(e)} /> : shareIn.length > 0 && <ShareInButton places={shareIn} title={e.title ?? typeLabel(e)} />}
        {signedIn ? (
          <>
            {canEditNote && !note && <button type="button" className="btn item-action" aria-pressed={editingNote} onClick={() => setEditingNote((v) => !v)}><Icon name="edit" />Add a note</button>}
            {canEditNote && item && collectionId && <button type="button" className="btn item-action" aria-pressed={editingTags} onClick={() => setEditingTags((v) => !v)}><Icon name="tag" />Tag</button>}
            {canEditNote && item && collectionId && <button type="button" className="btn item-action" aria-pressed={editingMetadata} onClick={() => setEditingMetadata((v) => !v)}><Icon name="code" />Metadata</button>}
            <AddToListButton entityId={e.id} editable={editable} fromItemId={fromItemId} />
            {canEditThing && !editing && <button type="button" className="btn item-action" onClick={() => setEditing(true)}><Icon name="tune" />Edit</button>}
            {/* Types made from this thing (plans/58): each opens its editor, handed this thing. */}
            {makesFrom(e).map((m) => <Link key={m.type} to={makeFromPath(m, e.id)} className="btn item-action"><Icon name="add" />{m.label}</Link>)}
            <span className="grow" />
            <MarkToggles entity={e} marks={marks} fromItemId={fromItemId} />
          </>
        ) : (
          <>
            <span className="grow" />
            <SignIn next={entityPath(e)} className="btn item-action"><Icon name="person" />Sign in to save</SignIn>
          </>
        )}
        {!menuInHeader && <Menu><EntityMenuItems entity={e} onRemove={onRemove} standalone={Boolean(item)} /></Menu>}
      </section>

      {/* The controls the row opens, below it: the note editor, the tag editor, the thread. */}
      {editingNote && (
        <collectionAct.Form className="flex flex-col gap-2" onSubmit={() => setEditingNote(false)}>
          <input type="hidden" name="intent" value="note" />
          <input type="hidden" name="item_id" value={item?.id} />
          <textarea className="field margin-note !text-[19px]" name="note" defaultValue={note ?? ""} rows={3} maxLength={5000} placeholder="A note on this item" autoFocus />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-text" onClick={() => setEditingNote(false)}>Cancel</button>
            <button type="submit" className="btn btn-filled btn-sm">Save</button>
          </div>
        </collectionAct.Form>
      )}
      {item && collectionId && editingTags && <ItemTags tags={item.tags ?? []} itemId={item.id} collectionId={collectionId} basePath={basePath} editing onDone={() => setEditingTags(false)} />}
      {item && collectionId && editingMetadata && <ItemMetadata metadata={item.metadata ?? {}} itemId={item.id} collectionId={collectionId} editing onDone={() => setEditingMetadata(false)} />}
      {item && collectionId && editingPicture && (
        <collectionAct.Form className="flex flex-col gap-2" onSubmit={() => setEditingPicture(false)}>
          <input type="hidden" name="intent" value="image" />
          <input type="hidden" name="item_id" value={item.id} />
          <input className="field" name="image" type="text" inputMode="url" aria-label="A picture for this item only, by its link" defaultValue={item.image ?? ""} maxLength={2048} placeholder="A picture for this item only: its link" autoFocus autoComplete="off" />
          {collectionAct.error && <p className="body-medium text-error">{collectionAct.error}</p>}
          <div className="flex justify-end gap-2">
            {item.image && <button type="submit" name="clear" value="1" className="btn btn-text mr-auto">Use the shared picture</button>}
            <button type="button" className="btn btn-text" onClick={() => setEditingPicture(false)}>Cancel</button>
            <button type="submit" className="btn btn-filled btn-sm">Save</button>
          </div>
        </collectionAct.Form>
      )}
      {item && collectionId && editingSource && (
        <collectionAct.Form className="flex flex-col gap-2" onSubmit={() => setEditingSource(false)}>
          <input type="hidden" name="intent" value="source" />
          <input type="hidden" name="item_id" value={item.id} />
          <div className="flex flex-wrap gap-2">
            <input className="field grow basis-40" name="source_name" aria-label="Source" defaultValue={item.source?.name ?? (item.source?.person ? `@${item.source.person.handle}` : "")} maxLength={200} placeholder="Source: Eater, a shop, or @someone" autoFocus autoComplete="off" />
            <input className="field grow basis-56" name="source_url" type="text" inputMode="url" aria-label="The source's link" defaultValue={item.source?.url ?? ""} maxLength={2000} placeholder="Its link, if there is one" autoComplete="off" />
          </div>
          {collectionAct.error && <p className="body-medium text-error">{collectionAct.error}</p>}
          <div className="flex justify-end gap-2">
            {item.source && <button type="submit" name="clear" value="1" className="btn btn-text mr-auto">Remove</button>}
            <button type="button" className="btn btn-text" onClick={() => setEditingSource(false)}>Cancel</button>
            <button type="submit" className="btn btn-filled btn-sm">Save</button>
          </div>
        </collectionAct.Form>
      )}

      {/* The item's thread, in the margin voice (plans/22). */}
      {item && collectionId && threadOpen && (
        <section id={`thread-${item.id}`} className="detail-thread" aria-label="Comments">
          <Thread collectionId={collectionId} itemId={item.id} token={token} canComment={canComment} admin={role === "admin"} viewerId={root.me?.id ?? null} onCount={setCommentCount} />
        </section>
      )}

      {friends && friends.length > 0 && <FriendsMarks entity={e} friends={friends} />}
    </>
  );
  // What is known about the thing, appended at the foot (plans/74): its tags and metadata here, its page, who added it and from where, then the record itself.
  const foot = !editing && (
    <footer className="detail-foot">
      {item && collectionId && !editingTags && <ItemTags tags={item.tags ?? []} itemId={item.id} collectionId={collectionId} basePath={basePath} editing={false} onDone={() => setEditingTags(false)} />}
      {item && collectionId && !editingMetadata && <ItemMetadata metadata={item.metadata ?? {}} itemId={item.id} collectionId={collectionId} editing={false} onDone={() => setEditingMetadata(false)} />}
      {/* The thing as a rich link: the rating its page gives, and the page's domain, linked (plans/38); its sources show in full under Links. */}
      {linkCount === 0 && <PageLine page={e.page} link className="body-small muted" />}
      {item && <Attribution item={item} canEdit={Boolean(canEditNote && collectionId)} editing={editingSource || editingPicture} onEdit={() => setEditingSource(true)} onPicture={() => setEditingPicture(true)} />}
      <p className="body-small muted">{provenanceOf(e)}</p>
      <p className="label-small muted">{e.size} bytes · {e.media_type}{e.subtype ? `; ${e.subtype}` : ""} · sha256 {e.content_hash.slice(0, 12)}…{facts && <> · {facts}</>}</p>
    </footer>
  );

  // A thing drawn as a map (places, routes): on wide screens the details and the links stack in a column to the left of the map, with no tabs; narrow screens keep the tabs, with the map above the details.
  if (columns) {
    return (
      <>
      {head}
      <div className="detail-map" data-tab={tab} style={{ "--detail-map-floor": `${frameHeight}px` } as CSSProperties}>
        {tabs}
        <div className="detail-map-view">{view}</div>
        <div id={`panel-${e.id}`} className="detail-map-main flex flex-col gap-5">{details}{foot}</div>
        {showTabs && (
          <section className="detail-map-links" aria-labelledby={`links-head-${e.id}`}>
            <h2 id={`links-head-${e.id}`} className="detail-map-links-head title-medium">Links</h2>
            <Links entity={e} signedIn={Boolean(signedIn)} here={here} />
          </section>
        )}
      </div>
      </>
    );
  }

  // A document has no tabs: its links follow everything else.
  if (doc) {
    const Sub = level === 1 ? "h2" : "h3";
    return (
      <div className="detail detail-doc">
        {head}
        {view}
        <hr className="detail-divider" />
        {details}
        {foot}
        {showTabs && (
          <section className="detail-links" aria-labelledby={`links-head-${e.id}`}>
            <Sub id={`links-head-${e.id}`} className="title-medium">Links</Sub>
            <Links entity={e} signedIn={Boolean(signedIn)} here={here} />
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="detail">
      {head}
      {tabs}
      {showTabs && tab === "links" ? (
        <div id={`panel-${e.id}`} role="tabpanel" aria-labelledby={`tab-links-${e.id}`}>
          <Links entity={e} signedIn={Boolean(signedIn)} here={here} />
        </div>
      ) : (
        <>
          {view}
          {details}
          {foot}
        </>
      )}
    </div>
  );
}

/**
 * Who added the item and how (plans/37): the person, when, the agent they
 * used, and where the thing came from, linked when the source has a link.
 * Editors add or change the source from here.
 */
function Attribution({ item, canEdit, editing, onEdit, onPicture }: { item: Item; canEdit: boolean; editing: boolean; onEdit: () => void; onPicture: () => void }) {
  const who = item.added_by;
  const source = item.source;
  const sourceLabel = source ? source.name || (source.url ? hostOf(source.url) : null) : null;
  const sourceLink = sourceLabel && (source?.url ? <a href={source.url} className="text-on-surface underline" target="_blank" rel="noopener noreferrer nofollow">{sourceLabel}</a> : <span className="text-on-surface">{sourceLabel}</span>);
  return (
    <p className="body-small muted">
      Added by{" "}
      {who.handle === "deleted" ? <span>a deleted person</span> : <Link to={`/@${who.handle}`} className="text-on-surface">{who.display_name || `@${who.handle}`}</Link>}
      {" "}{timeAgo(item.created_at)}
      {item.agent && <> with {item.agent.name}</>}
      {source?.person ? (
        // A person credited, with their collection after "in" when the credit names one.
        <>
          {" · from "}
          <Link to={`/@${source.person.handle}`} className="inline-flex items-baseline gap-1 text-on-surface"><Avatar person={source.person} size={16} className="self-center" />{source.person.display_name || `@${source.person.handle}`}</Link>
          {sourceLink && <>{" in "}{sourceLink}</>}
        </>
      ) : (
        sourceLink && <>{" · from "}{sourceLink}</>
      )}
      {canEdit && !editing && (
        <>
          <button type="button" className="btn btn-text btn-sm ml-1 align-baseline" onClick={onEdit}>{source ? "Edit source" : "Add source"}</button>
          <button type="button" className="btn btn-text btn-sm align-baseline" onClick={onPicture}>{item.image ? "Change picture" : "Use another picture"}</button>
        </>
      )}
    </p>
  );
}

function AddToListButton({ entityId, editable, fromItemId }: { entityId: string; editable: CollectionSummary[]; fromItemId: string | null }) {
  const act = useAction(entityWrite, { extra: { entity_id: entityId, ...(fromItemId ? { from_item_id: fromItemId } : {}) }, scope: "items" });
  if (editable.length === 0) return null;
  return (
    <Menu trigger={<><Icon name="add" />Add to</>} label="Add to a collection" triggerClassName="btn item-action" align="start">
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

/** An item's tags (plans/20), above the action row: each one filters its collection; Tag in the row opens the editor here. */
function ItemTags({ tags, itemId, collectionId, basePath, editing, onDone }: { tags: string[]; itemId: string; collectionId?: string; basePath?: string; editing: boolean; onDone: () => void }) {
  const act = useAction(collectionWrite, { extra: { collection_id: collectionId ?? "" }, scope: "items" });
  const pending = act.formData?.get("tags");
  const shown = typeof pending === "string" ? pending.split(",").map((t) => t.trim().replace(/^#+/, "").toLowerCase().replace(/\s+/g, "-")).filter(Boolean) : tags;
  if (editing) {
    return (
      <act.Form className="flex flex-col gap-2" onSubmit={onDone}>
        <input type="hidden" name="intent" value="tags" />
        <input type="hidden" name="item_id" value={itemId} />
        <input id={`tags-${itemId}`} className="field" name="tags" aria-label="Tags, separated by commas" defaultValue={tags.join(", ")} placeholder="Tags, separated by commas" autoFocus autoComplete="off" />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-text" onClick={onDone}>Cancel</button>
          <button type="submit" className="btn btn-filled btn-sm">Save</button>
        </div>
      </act.Form>
    );
  }
  if (shown.length === 0) return null;
  return (
    <section className="flex min-w-0 flex-wrap items-center gap-2" aria-label="Tags">
      {shown.map((t) => <Link key={t} to={`${basePath ?? ""}?tag=${encodeURIComponent(t)}`} className="chip">#{t}</Link>)}
    </section>
  );
}

/** A metadata value as read: a string as written, anything else as compact JSON. */
const metadataText = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));

/**
 * An item's metadata (plans/72), custom attributes in this collection: a list of names and values under the
 * tags; Metadata in the row edits it as one JSON object. A pending save shows what was sent.
 */
function ItemMetadata({ metadata, itemId, collectionId, editing, onDone }: { metadata: Record<string, unknown>; itemId: string; collectionId: string; editing: boolean; onDone: () => void }) {
  const act = useAction(collectionWrite, { extra: { collection_id: collectionId }, scope: "items" });
  const [problem, setProblem] = useState<string | null>(null);
  const pending = act.formData?.get("metadata");
  let shown = metadata;
  if (typeof pending === "string") {
    try {
      shown = (JSON.parse(pending || "{}") as Record<string, unknown> | null) ?? {};
    } catch {
      // The editor checks before it sends.
    }
  }
  if (editing) {
    const initial = Object.keys(metadata).length ? JSON.stringify(metadata, null, 2) : "";
    return (
      <form
        className="flex flex-col gap-2"
        onSubmit={(ev) => {
          ev.preventDefault();
          const form = new FormData(ev.currentTarget);
          const text = String(form.get("metadata") ?? "").trim();
          try {
            const parsed: unknown = text ? JSON.parse(text) : {};
            if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("Metadata is one JSON object, such as {\"condition\": \"mint\"}");
            // The API's limits, checked here so the editor stays open to fix them.
            if (Object.keys(parsed).length > 50) throw new Error("At most 50 names");
            if (Object.keys(parsed).some((k) => k.length < 1 || k.length > 64)) throw new Error("Each name is 1 to 64 characters");
            if (new TextEncoder().encode(JSON.stringify(parsed)).length > 8192) throw new Error("At most 8 KB as JSON");
          } catch (err) {
            setProblem(err instanceof SyntaxError ? `Not JSON: ${err.message}` : (err as Error).message);
            return;
          }
          setProblem(null);
          void act.submit(form);
          onDone();
        }}
      >
        <input type="hidden" name="intent" value="metadata" />
        <input type="hidden" name="item_id" value={itemId} />
        <textarea className="field font-mono body-small" name="metadata" aria-label="Metadata, as a JSON object" defaultValue={initial} rows={Math.min(14, Math.max(4, initial.split("\n").length + 1))} placeholder={'{"condition": "mint", "year": 1972}'} spellCheck={false} autoFocus />
        {(problem ?? act.error) && <p className="body-medium text-error">{problem ?? act.error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-text" onClick={onDone}>Cancel</button>
          <button type="submit" className="btn btn-filled btn-sm">Save</button>
        </div>
      </form>
    );
  }
  const entries = Object.entries(shown);
  if (entries.length === 0) return null;
  return (
    <dl className="source-facts" aria-label="Metadata">
      {entries.map(([k, v]) => (
        <div key={k}>
          <dt className="label-medium muted">{k}</dt>
          <dd className={`body-medium ${typeof v === "string" ? "" : "font-mono"}`}>{metadataText(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Friends by mark (plans/25): "Been: Ty, Sam · Want to go: Ana", in the type's words. */
function FriendsMarks({ entity, friends }: { entity: Pick<Entity, "media_type" | "subtype">; friends: { person: Person; kinds: MarkKind[] }[] }) {
  const words = markWordsFor(entity);
  const label: Record<MarkKind, string | null> = { done: words.done?.label ?? null, want: words.want?.label ?? null, own: words.own?.label ?? null, like: "Liked" };
  const groups = (["done", "want", "own", "like"] as MarkKind[])
    .map((k) => ({ k, people: friends.filter((f) => f.kinds.includes(k)).map((f) => f.person) }))
    .filter((g) => g.people.length > 0 && label[g.k]);
  if (groups.length === 0) return null;
  return (
    <section className="body-medium" aria-label="Friends">
      {groups.map((g, i) => (
        <span key={g.k}>
          {i > 0 && <span className="muted"> · </span>}
          <span className="muted">{label[g.k]}: </span>
          {g.people.map((p, j) => <span key={p.id}>{j > 0 && ", "}<Link to={`/@${p.handle}`} className="link">{p.display_name || `@${p.handle}`}</Link></span>)}
        </span>
      ))}
    </section>
  );
}
