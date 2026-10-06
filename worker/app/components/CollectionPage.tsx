import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, Outlet, useFetcher, useLocation, useMatches, useNavigate, useNavigation, useSearchParams, useViewTransitionState } from "react-router";
import { AvatarGroup } from "./Avatar";
import { LAST_OPEN_KEY } from "./AddFlow";
import { useMenuDeps } from "./ContextMenu";
import { hero } from "../lib/dim";
import { itemEntries } from "../lib/menus";
import { AddPopover } from "./AddPopover";
import { PageActions } from "./PageActions";
import { PageHeader } from "./PageHeader";
import { ItemCard, ItemListRow } from "./Cards";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { MenuItem } from "./Menu";
import { entryFor, Renderer } from "./Renderer";
import type { CollectionData } from "../lib/collection.server";
import { plural, timeAgo } from "../lib/format";
import { rememberItems } from "../lib/cache";
import { placeFeatures } from "../lib/geo";
import { TYPE_OPTIONS, typeKey, typeMeta, type Activity, type CollectionSummary, type Display, type DisplayOverride, type IconName, type Item, displayFor } from "../lib/types";
import type { Entry } from "@menagerie/renderers/registry";
import { useRoot } from "../root";

// The collection page as a document (plans/10, Layout): centered title and
// description, one row with the count and age at the left and the actions at
// the right, then the view. Modes and the open item are child routes; the
// parent owns the items and the selection, and hands them down as context.

export type View = "list" | "grid" | "many" | "ranked";
/** The stored name for a view; "map" is the older name of the type's own view (plans/13). */
const asView = (v: string | null | undefined): View | null => (v === "map" ? "many" : v === "list" || v === "grid" || v === "many" || v === "ranked" ? v : null);
export type Mode = "item" | "select" | "reorder" | "add" | "share" | null;

export interface CollectionContext {
  data: CollectionData;
  items: Item[];
  view: View;
  selected: Set<string>;
  setSelected: (s: Set<string>) => void;
  collections: CollectionSummary[];
  close: () => void;
}

export function modeOf(matches: ReturnType<typeof useMatches>): Mode {
  const last = matches[matches.length - 1]?.id ?? "";
  if (last.endsWith("-item")) return "item";
  if (last.endsWith("-select")) return "select";
  if (last.endsWith("-reorder")) return "reorder";
  if (last.endsWith("-add")) return "add";
  if (last.endsWith("-share")) return "share";
  return null;
}

/** The renderer that shows every item at once, when all the items share a type whose renderer has a many mode. */
function manyEntryFor(items: Item[]): Entry | null {
  const withBytes = items.filter((i) => i.entity.body);
  if (withBytes.length === 0) return null;
  const first = entryFor(withBytes[0]!.entity);
  if (!first.modes.includes("many") || first.trust !== "page") return null;
  return withBytes.every((i) => entryFor(i.entity).script === first.script) ? first : null;
}

function defaultView(c: CollectionData["collection"], many: Entry | null, display: Display): View {
  const stored = asView(c.default_view);
  if (stored && (stored !== "many" || many)) return stored;
  if (c.kind === "ranked") return "ranked";
  // The owner's display, else the type's (plans/20): marbles open as a grid, not their tray.
  const typed = asView(display.view);
  if (typed && (typed !== "many" || many)) return typed;
  if (many) return "many";
  if (c.items.length > 0 && c.items.every((i) => Boolean(i.entity.preview_url) || entryFor(i.entity).modes.includes("preview"))) return "grid";
  return "list";
}

export function CollectionPage({ data, actionData, collections, typeFilter, chips }: {
  data: CollectionData;
  actionData?: { error?: string; redirect?: string } | null;
  collections: CollectionSummary[];
  typeFilter?: string | null;
  chips?: ReactNode;
}) {
  const { collection: c, basePath, savedMode } = data;
  // The global Add defaults to the collection last open (AddFlow).
  useEffect(() => {
    if (savedMode) return;
    try {
      window.sessionStorage.setItem(LAST_OPEN_KEY, c.id);
    } catch {
      // Private mode or storage off: Add falls back to Saved.
    }
  }, [c.id, savedMode]);
  const root = useRoot();
  const me = root?.me ?? null;
  const navigate = useNavigate();
  const navigation = useNavigation();
  const matches = useMatches();
  const mode = modeOf(matches);
  const [params, setParams] = useSearchParams();
  const { search } = useLocation();
  const fetcher = useFetcher();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // "Edit details" from a context menu arrives as ?edit=1.
  const [editing, setEditing] = useState(() => params.get("edit") === "1");
  const menuDeps = useMenuDeps();
  // Closing the dialog drops ?edit=1, so a reload does not reopen it.
  useEffect(() => {
    if (editing || params.get("edit") !== "1") return;
    const next = new URLSearchParams(params);
    next.delete("edit");
    setParams(next, { replace: true, preventScrollReset: true });
  }, [editing, params, setParams]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [mapExpanded, setMapExpanded] = useState(false);

  // A tag narrows the list (plans/20); the loader asks the API for it too, so long lists filter on the server.
  const tag = params.get("tag");
  const items = useMemo(() => c.items.filter((i) => (!typeFilter || typeKey(i.entity) === typeFilter) && (!tag || (i.tags ?? []).includes(tag))), [c.items, typeFilter, tag]);
  const display = displayFor(c);
  const features = useMemo(() => placeFeatures(items), [items]);
  // What a many-mode renderer gets: every item with its bytes, in order.
  const renderItems = useMemo(() => items.filter((i) => i.entity.body).map((i) => ({ id: i.entity.id, body: i.entity.body!, title: i.entity.title ?? null, media_type: i.entity.media_type, subtype: i.entity.subtype ?? null })), [items]);
  const many = useMemo(() => (root?.renderOrigin ? manyEntryFor(items) : null), [items, root?.renderOrigin]);
  const view: View = asView(params.get("view")) ?? defaultView(c, many, display);
  const canEdit = c.role === "edit" || c.role === "admin";
  const admin = c.role === "admin";
  const own = me?.id === c.owner.id;
  const signedIn = Boolean(me);
  const collaborators = (data.acl?.grants ?? []).filter((g) => g.principal_kind === "person" && (g.role === "edit" || g.role === "admin")).map((g) => g.principal as { id: string; handle: string; display_name: string; avatar?: string | null }).filter(Boolean);

  useEffect(() => {
    if (actionData?.redirect) navigate(actionData.redirect);
  }, [actionData, navigate]);
  const close = () => {
    setSelected(new Set());
    // The open item's dialog turns back into its thumbnail (ItemOverlay).
    navigate(basePath + search, { viewTransition: mode === "item" });
  };
  // During that closing transition the thumbnail of the item that was open carries the shared name.
  const closing = useViewTransitionState(basePath + search);
  // The open item's thumbnail never carries the name while its dialog does: one element per name per snapshot.
  const openId = matches.find((m) => m.params.entityId)?.params.entityId ?? null;
  const heroFor = (i: Item) => (i.entity.id === openId ? "none" : closing && hero.id === i.entity.id ? "hero" : "auto");
  // Opening an item shows what this list already holds, with no call (plans/17).
  useEffect(() => rememberItems(items), [items]);
  const ctx: CollectionContext = { data, items, view, selected, setSelected, collections, close };
  const setView = (v: View) => {
    const next = new URLSearchParams(params);
    if (v === defaultView(c, many, display)) next.delete("view");
    else next.set("view", v);
    setParams(next, { replace: true });
  };
  const itemPath = (i: Item) => `${basePath}/e/${i.entity.id}${search}`;
  const menuFor = (item: Item) => () => itemEntries({ item, collection: c, to: itemPath(item), canEdit: c.role === "edit" || c.role === "admin", signedIn: Boolean(me), collections }, menuDeps);
  const selecting = mode === "select";
  const reordering = mode === "reorder";
  const sortedByView = view === "ranked" ? [...items].sort((a, b) => (b.score ?? -1) - (a.score ?? -1)) : items;
  const showsMany = view === "many" && many !== null && items.length > 0 && !reordering;

  return (
    <main className="page h-feed">
      {/* Modes render their own bar at the top of the page */}
      {(selecting || reordering) && <Outlet context={ctx} />}

      {/* The band keeps the view's title with a way back; beside it the counts and details; at its end the actions. */}
      <PageHeader
        caption={
          <>
            {savedMode ? plural(items.length, "thing") : `${KIND_LABEL[c.kind] ?? "Collection"} · ${plural(items.length, "thing")}`}
            <br />
            {[!own ? `Shared by ${c.owner.display_name || `@${c.owner.handle}`}` : null, `Updated ${timeAgo(c.updated_at)}`, !savedMode && c.visibility && c.visibility !== "private" ? c.visibility[0]!.toUpperCase() + c.visibility.slice(1) : null].filter(Boolean).join(" · ")}
          </>
        }
        actions={
          <PageActions
            before={
              <>
                {collaborators.length > 0 && <span className="mr-2"><AvatarGroup people={collaborators} size={28} /></span>}
                {!signedIn && <Link to={`/login?next=${encodeURIComponent(basePath)}`} className="btn btn-filled mr-2">Sign in to save</Link>}
              </>
            }
            add={canEdit ? <AddPopover collection={c} collections={collections} /> : undefined}
            shareTo={admin && !savedMode ? `${basePath}/share${search}` : undefined}
          >
            {signedIn && !own && !savedMode && (
              <fetcher.Form method="post"><input type="hidden" name="intent" value="follow" /><input type="hidden" name="on" value="1" /><MenuItem icon="rss" type="submit">Follow</MenuItem></fetcher.Form>
            )}
            {canEdit && items.length > 1 && <MenuItem icon="select" onClick={() => navigate(`${basePath}/select${search}`)}>Select</MenuItem>}
            {canEdit && c.kind !== "ranked" && items.length > 1 && <MenuItem icon="reorder" onClick={() => navigate(`${basePath}/reorder${search}`)}>Reorder</MenuItem>}
            {signedIn && <fetcher.Form method="post"><input type="hidden" name="intent" value="duplicate" /><MenuItem icon="copy" type="submit">Duplicate</MenuItem></fetcher.Form>}
            <a className="menu-item" role="menuitem" href={`/api/collections/${c.id}/export?format=json${data.token ? `&token=${encodeURIComponent(data.token)}` : ""}`}><Icon name="download" />Export JSON</a>
            {features.length > 0 && <a className="menu-item" role="menuitem" href={`/api/collections/${c.id}/export?format=geojson${data.token ? `&token=${encodeURIComponent(data.token)}` : ""}`}><Icon name="map" />Export GeoJSON</a>}
            {admin && !savedMode && <MenuItem icon="edit" onClick={() => setEditing(true)}>Edit</MenuItem>}
            {admin && !savedMode && <MenuItem icon="delete" danger onClick={() => setConfirmDelete(true)}>Delete collection</MenuItem>}
          </PageActions>
        }
      />
      {savedMode ? (
        <h1 className="sr-only">Saved</h1>
      ) : (
        !selecting && !reordering && <h1 className="p-name title-serif mb-3 text-[34px] leading-[1.1] compact:text-[48px]">{c.title}</h1>
      )}

      {!selecting && !reordering && (
        <>
          {/* The owner's words about the collection lead the page. */}
          {/* The description, with the view switches at its right end. */}
          <div className="flex items-start gap-4">
            <p className="p-summary margin-note large measure grow">{c.description}</p>
            <div className="-mr-2 flex flex-none items-center" role="group" aria-label="View">
              <button type="button" className="btn btn-icon" aria-label="List" title="List" aria-pressed={view === "list"} onClick={() => setView("list")}><Icon name="list" /></button>
              <button type="button" className="btn btn-icon" aria-label="Grid" title="Grid" aria-pressed={view === "grid"} onClick={() => setView("grid")}><Icon name="grid" /></button>
              {many && <button type="button" className="btn btn-icon" aria-label={many.many?.label ?? "All"} title={many.many?.label ?? "All"} aria-pressed={view === "many"} onClick={() => setView("many")}><Icon name={(many.many?.icon ?? "grid") as IconName} /></button>}
              {c.kind === "ranked" && <button type="button" className="btn btn-icon" aria-label="Ranked" title="Ranked" aria-pressed={view === "ranked"} onClick={() => setView("ranked")}><Icon name="ranked" /></button>}
            </div>
          </div>
          {actionData?.error && <p className="body-medium text-error mt-3">{actionData.error}</p>}
        </>
      )}

      {chips}
      {!selecting && !reordering && (c.tags ?? []).length > 0 && <TagChips tags={c.tags ?? []} current={tag} />}

      <div className="mt-6">
        <div className="min-w-0 grow">
          {items.length === 0 ? (
            <EmptyState savedMode={savedMode} canEdit={canEdit} basePath={basePath} />
          ) : reordering ? (
            <ReorderList key={items.map((i) => i.id).join(",")} items={items} />
          ) : view === "grid" ? (
            <ul className="grid-cards">
              {items.map((item) => (
                <li key={item.id}><ItemCard item={item} to={itemPath(item)} selecting={selecting} selected={selected.has(item.id)} onSelect={() => toggle(selected, setSelected, item.id)} menu={menuFor(item)} hero={heroFor(item)} display={display} /></li>
              ))}
            </ul>
          ) : showsMany ? (
            <div className={`many-split ${mapExpanded ? "expanded" : ""}`}>
              <div className="many-side">
                <div className="many-pane">
                  <Renderer entity={{ id: c.id, media_type: renderItems[0]!.media_type, subtype: renderItems[0]!.subtype, title: c.title }} mode="many" items={renderItems} height="100%" className="h-full" onMessage={(m) => { if (m.select) navigate(`${basePath}/e/${m.select}${search}`); }} />
                  <button type="button" className="btn btn-icon many-toggle" aria-label={mapExpanded ? "Shrink" : "Expand"} title={mapExpanded ? "Shrink" : "Expand"} onClick={() => setMapExpanded((v) => !v)}><Icon name={mapExpanded ? "collapse" : "expand"} /></button>
                </div>
              </div>
              <div className="many-list min-w-0">
                <ol className="flex flex-col">
                {items.map((item) => <ItemListRow key={item.id} item={item} to={itemPath(item)} selecting={selecting} selected={selected.has(item.id)} onSelect={() => toggle(selected, setSelected, item.id)} menu={menuFor(item)} hero={heroFor(item)} />)}
              </ol>
              </div>
            </div>
          ) : (
            <ol className="flex flex-col">
              {sortedByView.map((item, i) => (
                <ItemListRow key={item.id} item={item} to={itemPath(item)} selecting={selecting} selected={selected.has(item.id)} onSelect={() => toggle(selected, setSelected, item.id)} position={view === "ranked" ? i + 1 : undefined} menu={menuFor(item)} hero={heroFor(item)} />
              ))}
            </ol>
          )}

          {!selecting && !reordering && !savedMode && <ActivityPanel collectionId={c.id} token={data.token} />}
        </div>
        {!selecting && !reordering && <Outlet context={ctx} />}
      </div>

      {editing && (
        <Dialog title="Edit collection" onClose={() => setEditing(false)}>
          <fetcher.Form method="post" className="flex flex-col gap-4" onSubmit={() => setEditing(false)}>
            <input type="hidden" name="intent" value="edit" />
            <input type="hidden" name="was_slug" value={c.slug} />
            <div>
              <label className="field-label" htmlFor="edit-title">Name</label>
              <input id="edit-title" className="field" name="title" defaultValue={c.title} required maxLength={80} />
              <div className="counter">{c.title.length}/80</div>
            </div>
            <div>
              <label className="field-label" htmlFor="edit-description">Description</label>
              <textarea id="edit-description" className="field" name="description" defaultValue={c.description ?? ""} rows={3} maxLength={280} />
            </div>
            <div>
              <label className="field-label" htmlFor="edit-slug">Address</label>
              <div className="flex items-center gap-1 body-medium muted"><span>/@{c.owner.handle}/</span><input id="edit-slug" className="field" name="slug" defaultValue={c.slug} pattern="[a-z0-9][a-z0-9-]{0,78}[a-z0-9]|[a-z0-9]" /></div>
            </div>
            <div>
              <label className="field-label" htmlFor="edit-view">Opens as</label>
              <select id="edit-view" className="field" name="default_view" defaultValue={asView(c.default_view) ?? ""}>
                <option value="">Follow the layout</option>
                <option value="list">List</option>
                <option value="grid">Grid</option>
                {many && <option value="many">{many.many?.label ?? "All"}</option>}
                {c.kind === "ranked" && <option value="ranked">Ranked</option>}
              </select>
            </div>
            <DisplayFields current={c.display ?? null} base={displayFor({ type: c.type })} />
            {c.kind !== "saved" && (
              <div>
                <label className="field-label" htmlFor="edit-type">Holds</label>
                <select id="edit-type" className="field" name="type" defaultValue={c.item_type ? typeKey({ media_type: c.item_type, subtype: c.item_subtype ?? null }) : ""}>
                  <option value="">{c.type && c.type_source === "items" ? `Anything (so far, ${typeMeta(c.type).plural.toLowerCase()})` : "Anything"}</option>
                  {TYPE_OPTIONS.map((t) => <option key={t.key} value={t.key}>{t.meta.plural}</option>)}
                </select>
              </div>
            )}
            <div className="flex justify-end gap-2"><button type="button" className="btn btn-text" onClick={() => setEditing(false)}>Cancel</button><button type="submit" className="btn btn-filled" disabled={navigation.state !== "idle"}>Save</button></div>
          </fetcher.Form>
        </Dialog>
      )}
      {confirmDelete && (
        <Dialog title="Delete this collection?" onClose={() => setConfirmDelete(false)} actions={
          <>
            <button type="button" className="btn btn-text" onClick={() => setConfirmDelete(false)}>Cancel</button>
            <fetcher.Form method="post"><input type="hidden" name="intent" value="delete" /><button type="submit" className="btn btn-error">Delete</button></fetcher.Form>
          </>
        }>
          <p className="body-large">“{c.title}” and its {plural(c.item_count, "item")} go. The things themselves stay in your other collections.</p>
        </Dialog>
      )}
    </main>
  );
}

const KIND_LABEL: Record<string, string> = { list: "Collection", ranked: "Ranked collection", saved: "Saved" };

function toggle(selected: Set<string>, set: (s: Set<string>) => void, id: string) {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  set(next);
}

function EmptyState({ savedMode, canEdit, basePath }: { savedMode: boolean; canEdit: boolean; basePath: string }) {
  return (
    <div className="flex flex-col items-start gap-3 pt-16">
      <Icon name={savedMode ? "bookmark" : "bookmarks"} className="!h-12 !w-12 muted" />
      <p className="body-large">{savedMode ? "Nothing saved here yet." : "Nothing in this collection yet."}</p>
      {canEdit && (
        <div className="flex gap-2">
          <Link to={`${basePath}/add`} className="btn btn-filled"><Icon name="add" />Add</Link>
          <Link to="/import" className="btn btn-outlined"><Icon name="import" />Import</Link>
        </div>
      )}
    </div>
  );
}

/** Reorder mode: drag rows, or use the arrows; each drop writes one fractional position. */
function ReorderList({ items }: { items: Item[] }) {
  const fetcher = useFetcher();
  const [order, setOrder] = useState(items);
  const [dragging, setDragging] = useState<string | null>(null);
  const commit = (list: Item[], movedId: string) => {
    const idx = list.findIndex((i) => i.id === movedId);
    const after = idx > 0 ? list[idx - 1]!.id : "";
    fetcher.submit({ intent: "reorder", item_id: movedId, after }, { method: "post" });
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    const list = [...order];
    const [m] = list.splice(from, 1);
    list.splice(to, 0, m!);
    setOrder(list);
    commit(list, m!.id);
  };
  return (
    <ol className="flex flex-col">
      {order.map((item, i) => (
        <li
          key={item.id}
          draggable
          onDragStart={(e) => { setDragging(item.id); e.dataTransfer.effectAllowed = "move"; }}
          onDragOver={(e) => { e.preventDefault(); if (dragging && dragging !== item.id) { const from = order.findIndex((x) => x.id === dragging); const list = [...order]; const [m] = list.splice(from, 1); list.splice(i, 0, m!); setOrder(list); } }}
          onDrop={(e) => { e.preventDefault(); if (dragging) commit(order, dragging); setDragging(null); }}
          onDragEnd={() => setDragging(null)}
          className={`row-item cursor-grab ${dragging === item.id ? "opacity-50" : ""}`}
        >
          <Icon name="drag" className="muted" />
          <span className="label-large tabular muted w-6 text-right">{i + 1}</span>
          <span className="min-w-0 grow title-medium truncate">{item.entity.title ?? typeMeta(item.entity).label}</span>
          <button type="button" className="btn btn-icon" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}><Icon name="prev" className="rotate-90" /></button>
          <button type="button" className="btn btn-icon" aria-label="Move down" disabled={i === order.length - 1} onClick={() => move(i, i + 1)}><Icon name="next" className="rotate-90" /></button>
        </li>
      ))}
    </ol>
  );
}

/** Who changed what, fetched the first time it opens rather than with every view of the page (plans/17). */
function ActivityPanel({ collectionId, token }: { collectionId: string; token: string | null }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<Activity[] | null>(null);
  const [failed, setFailed] = useState(false);
  const toggle = () => {
    setOpen((v) => !v);
    if (entries || open) return;
    fetch(`/api/collections/${collectionId}/activity?limit=10${token ? `&token=${encodeURIComponent(token)}` : ""}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? (r.json() as Promise<{ items: Activity[] }>) : Promise.reject(new Error(String(r.status)))))
      .then((j: { items: Activity[] }) => setEntries(j.items))
      .catch(() => setFailed(true));
  };
  return (
    <section className="mt-6">
      <button type="button" className="btn btn-text !px-0 muted" aria-expanded={open} onClick={toggle}>
        <Icon name="history" />{open ? "Hide activity" : "Show activity"}<Icon name="down" className={open ? "rotate-180" : ""} />
      </button>
      {open && (
        <ul className="mt-2 flex flex-col gap-1 body-medium muted" aria-busy={!entries && !failed}>
          {failed && <li>Could not load the activity.</li>}
          {!entries && !failed && <li>Loading…</li>}
          {entries?.map((a) => (
            <li key={a.seq}>
              {a.actor ? <Link to={`/@${a.actor.handle}`} className="text-on-surface">@{a.actor.handle}</Link> : "someone"}{a.via ? ` via ${a.via}` : ""} {a.verb}
              {a.target?.title ? ` ${a.target.title}` : ""} · {timeAgo(a.at)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The tags the collection's items carry, as filters (plans/20): the chosen one stands out, choosing it again clears it. */
function TagChips({ tags, current }: { tags: { tag: string; count: number }[]; current: string | null }) {
  const [params] = useSearchParams();
  const to = (t: string | null) => {
    const next = new URLSearchParams(params);
    if (t) next.set("tag", t);
    else next.delete("tag");
    const q = next.toString();
    return q ? `?${q}` : "?";
  };
  return (
    <nav className="mt-4 flex flex-wrap gap-x-5 gap-y-2" aria-label="Tags">
      {tags.slice(0, 24).map(({ tag, count }) => (
        <Link key={tag} to={to(current === tag ? null : tag)} className="type-filter" aria-current={current === tag ? "true" : undefined} preventScrollReset>
          #{tag} <span className="muted">{count}</span>
        </Link>
      ))}
      {current && <Link to={to(null)} className="type-filter muted" preventScrollReset>Clear</Link>}
    </nav>
  );
}

const PREVIEW_LABEL = { image: "Pictures", text: "Names as type", icon: "Icons", none: "Nothing" } as const;

/** The collection's display settings (plans/20); each starts at "the type's default", which leaves the field unset. */
function DisplayFields({ current, base }: { current: DisplayOverride | null; base: Display }) {
  const field = (name: string, label: string, value: string | undefined, options: [string, string][], fallback: string) => (
    <div>
      <label className="field-label" htmlFor={`edit-${name}`}>{label}</label>
      <select id={`edit-${name}`} className="field" name={`display_${name}`} defaultValue={value ?? ""}>
        <option value="">{`Type default (${fallback})`}</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
  return (
    <fieldset className="flex flex-col gap-4">
      <input type="hidden" name="display_fields" value="1" />
      {field("preview", "Cards show", current?.preview, Object.entries(PREVIEW_LABEL), PREVIEW_LABEL[base.preview].toLowerCase())}
      {field("align", "Pictures sit", current?.align, [["center", "Centered"], ["top-left", "Top left"]], base.align === "top-left" ? "top left" : "centered")}
      {field("frame", "Frames", current?.frame === undefined ? undefined : current.frame ? "on" : "off", [["on", "On"], ["off", "Off"]], base.frame ? "on" : "off")}
      {field("caption", "Captions", current?.caption, [["start", "Left"], ["center", "Centered"]], base.caption === "center" ? "centered" : "left")}
    </fieldset>
  );
}
