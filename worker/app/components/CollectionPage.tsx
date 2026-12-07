import { Outlet, useMatches, useNavigate, useSearch } from "@tanstack/react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAction } from "../lib/action";
import { hero, useHero } from "../lib/hero";
import { Link, useGo, useHere } from "../lib/nav";
import { collectionWrite, type CollectionData } from "../server/collections";
import { CollectionCtx, type CollectionContext, type CollectionSearch, type View } from "./modes/context";
import { AvatarGroup } from "./Avatar";
import { LAST_OPEN_KEY } from "./AddFlow";
import { useContextMenu, useMenuDeps, type MenuEntry } from "./ContextMenu";
import { itemEntries } from "../lib/menus";
import { itemShareUrl } from "../lib/share";
import { AddPopover } from "./AddPopover";
import { PageActions } from "./PageActions";
import { PageHeader } from "./PageHeader";
import { ItemCard, ItemCardPlaceholder, ItemListRow, ItemRowPlaceholder } from "./Cards";
import { CoverMosaic } from "./Cover";
import { LoadMore } from "./LoadMore";
import { AgentInvite } from "./AgentInvite";
import { Thread } from "./Comments";
import { InlineEdit } from "./InlineEdit";
import { Popover } from "./Popover";
import { ViewSettings, type ViewChoice } from "./ViewSettings";
import { RankCompare } from "./RankCompare";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { Menu, MenuItem, MenuLink, MenuRadio, MenuSeparator, MenuStatus, Submenu } from "./Menu";
import { canRender, entryFor, Renderer } from "./Renderer";
import { manyEntryFor } from "../lib/many";
import { Markdown } from "../lib/markdown";
import { plural, timeAgo } from "../lib/format";
import { collectionPagesQuery } from "../lib/queries";
import { rememberItems } from "../lib/known";
import { placeFeatures } from "../lib/geo";
import { TYPE_OPTIONS, countOf, describeEntity, typeKey, typeMeta, type Activity, type Collection, type CollectionSummary, type Display, type IconName, type Item, type Section, displayFor } from "../lib/types";
import { sharedType } from "../lib/listing";
import type { Entry } from "@menagerie/renderers/registry";
import { useRoot } from "../lib/session";
import { useReveal } from "../lib/reveal";
import { holdNeutralPage } from "../lib/theme";
import { anchorFor, arrange, dropMessage, incoming, outgoing, type Dragged, type Effect } from "../lib/drop";
import { moveWithin, spotsOf, transfer } from "../lib/dropActions";
import { clipboardCut, DropSection, takeIn, useCollectionDrops, useDnd, type Edge, type ItemDndContext } from "./ItemDnd";

// The collection page as a document (plans/10, Layout): centered title and
// description, one row with the count and age at the left and the actions at
// the right, then the view. Modes and the open item are child routes; the
// parent owns the items and the selection, and hands them down as context.

export type { View } from "./modes/context";
import { Heart } from "./Heart";
import { SignIn } from "./SignIn";
import { collectionView, useEmbedContext } from "../lib/embedContext";
import { idOfSegment, itemPathIn } from "../lib/urls";

const MARK_NAMES = { want: "Want", done: "Done", own: "Own", like: "Liked" } as const;
/** The stored name for a view; "map" is the older name of the type's own view (plans/13). */
const asView = (v: string | null | undefined): View | null => (v === "map" ? "many" : v === "ranked" ? "list" : v === "list" || v === "grid" || v === "many" || v === "stack" ? v : null);

/** The sections as the page draws them (plans/30): the API always gives at least one; the first is the default, where members with a null section are. */
export function sectionsOf(c: Pick<CollectionSummary, "sections" | "description" | "default_view">): Section[] {
  return c.sections?.length ? c.sections.map((sec) => ({ ...sec, id: sec.id ?? "" })) : [{ id: "", header: c.description ?? null, view: c.default_view ?? null }];
}
/** The anchor on the page (plans/30): the section's own id, which the server makes as `s-…`; the first section with no id is `s-default`. */
const anchorOf = (sec: Section) => (sec.id ? (sec.id.startsWith("s-") ? sec.id : `s-${sec.id}`) : "s-default");
/** The id of the section an item is in. */
const sectionOf = (i: Item, sections: Section[]) => (i.section && sections.some((s) => s.id === i.section) ? i.section : sections[0]!.id);
type SectionView = "list" | "grid" | "stack" | "many";
const SECTION_VIEWS: { value: SectionView; label: string; icon: IconName }[] = [{ value: "list", label: "List", icon: "list" }, { value: "grid", label: "Grid", icon: "grid" }, { value: "stack", label: "Stack", icon: "text" }];
/** A section's views: the three every section has, and its own many view (a map, a wall) when its things share a type that has one (plans/30). */
const sectionViews = (many: Entry | null) => (many ? [...SECTION_VIEWS, { value: "many" as const, label: many.many?.label ?? "All", icon: (many.many?.icon ?? "grid") as IconName }] : SECTION_VIEWS);
export type Mode = "item" | "select" | "reorder" | "add" | "share" | null;

/** The mode a child route puts the page in, read from the deepest match's route id. */
export function modeOf(matches: { routeId: string }[]): Mode {
  const last = matches[matches.length - 1]?.routeId ?? "";
  if (last.endsWith("/e/$entityId")) return "item";
  if (last.endsWith("/select")) return "select";
  if (last.endsWith("/reorder")) return "reorder";
  if (last.endsWith("/add")) return "add";
  if (last.endsWith("/share")) return "share";
  return null;
}

/** The orders a collection's items come in, as View settings names them. */
const ITEM_SORTS: [ItemSort, string][] = [["position", "By hand"], ["added", "Date added"], ["updated", "Date updated"], ["name", "Name"]];
/** Rank orders (plans/54): the viewer's, the owner's, everyone's, or one person's as `rank@handle`. */
type RankSort = "rank" | "rank_mine" | "rank_owner" | "rank_everyone" | `rank@${string}`;
type ItemSort = "position" | "added" | "updated" | "name" | RankSort;
const isRank = (s: string): s is RankSort => s === "rank" || s.startsWith("rank_") || s.startsWith("rank@");
const asItemSort = (s: unknown): ItemSort | null => (typeof s === "string" && (s === "position" || s === "added" || s === "updated" || s === "name" || isRank(s)) ? (s as ItemSort) : null);

function defaultView(c: CollectionData["collection"], many: Entry | null, display: Display): View {
  const stored = asView(c.default_view);
  if (stored && (stored !== "many" || many)) return stored;
  // The owner's display, else the type's (plans/20): marbles open as a grid, not their tray.
  const typed = asView(display.view);
  if (typed && (typed !== "many" || many)) return typed;
  if (many) return "many";
  if (c.items.length > 0 && c.items.every((i) => Boolean(i.entity.preview_url) || entryFor(i.entity).modes.includes("preview"))) return "grid";
  return "list";
}

export function CollectionPage({ data, collections, typeFilter, markFilter, chips }: {
  data: CollectionData;
  collections: CollectionSummary[];
  typeFilter?: string | null;
  /** Saved's mark chips (plans/25). */
  markFilter?: "want" | "done" | "own" | "like" | null;
  chips?: ReactNode;
}) {
  const { collection: served, basePath, savedMode } = data;
  // Edits show at once: the fields an edit changed lie over the collection the
  // page was served until the page's data comes back, which then wins; a save
  // that fails drops them, and the old values return.
  const [pending, setPending] = useState<{ over: Collection; fields: Partial<Collection> } | null>(null);
  const c: Collection = pending && pending.over === served ? { ...served, ...pending.fields } : served;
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
  const navigate = useGo();
  const setSearch = useNavigate();
  const matches = useMatches();
  const mode = modeOf(matches);
  const params = useSearch({ strict: false }) as CollectionSearch;
  const { search } = useHere();
  const act = useAction(collectionWrite, { extra: { collection_id: c.id }, scope: "items" });
  /** Saves an edit and shows its fields at once (see `pending`). */
  const editNow = (fields: Partial<Collection>, form: Record<string, string>) => {
    setPending((p) => ({ over: served, fields: { ...(p && p.over === served ? p.fields : {}), ...fields } }));
    return act.submit({ intent: "edit", ...form }).then(
      (r) => {
        if ((r as { error?: string | null } | null)?.error) setPending(null);
        return r;
      },
      (err: unknown) => {
        setPending(null);
        throw err;
      },
    );
  };
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // "Edit details" from a context menu arrives as ?edit=1.
  const [editing, setEditing] = useState(() => params.edit === "1");
  // With no description, none is drawn; "Add a description" shows beside the name while the owner edits it (as a section's does), and opens the field.
  const [describing, setDescribing] = useState(false);
  const menuDeps = useMenuDeps();
  // Closing the dialog drops ?edit=1, so a reload does not reopen it.
  useEffect(() => {
    if (editing || params.edit !== "1") return;
    void setSearch({ search: (prev: Record<string, unknown>) => ({ ...prev, edit: undefined }), replace: true, resetScroll: false } as never);
  }, [editing, params.edit, setSearch]);
  const [mapExpanded, setMapExpanded] = useState(false);
  const pane = useRef<HTMLDivElement>(null);
  // On a phone the pane grows in the page, so a bigger map scrolls up under the band; the fixed side pane on a wide screen stays where it is.
  const toggleMap = () => {
    setMapExpanded((v) => !v);
    const p = pane.current;
    if (p && !mapExpanded && getComputedStyle(p.parentElement!).position !== "fixed") requestAnimationFrame(() => p.scrollIntoView({ block: "start", behavior: "smooth" }));
  };
  // The row the pointer is on, which the side map centers (Handle.focus).
  const [pointed, setPointed] = useState<string | null>(null);
  // The collection's thread (plans/22) stands at the page's right edge while open; the band's count follows it.
  // In the address (?comments=1, plans/67), replaced, so a reload reopens it.
  const commentsOpen = params.comments === "1";
  const setCommentsOpen = (open: boolean | ((v: boolean) => boolean)) => {
    const next = typeof open === "function" ? open(commentsOpen) : open;
    void setSearch({ search: (prev: Record<string, unknown>) => ({ ...prev, comments: next ? "1" : undefined }), replace: true, resetScroll: false } as never);
  };
  const [commentCount, setCommentCount] = useState<number | null>(null);
  // Who changed what, as a dialog: opened from the More menu on a phone, where the caption's "Updated …" isn't.
  const [changesOpen, setChangesOpen] = useState(false);
  const comments = commentCount ?? c.comment_count ?? 0;

  // A tag narrows the list (plans/20); the loader asks the API for it too, so long lists filter on the server.
  const tag = params.tag ?? null;
  // The first page came with the route; the rest arrive as the reader scrolls (plans/24), one list for everything below.
  // The items' order (plans/11): asked for in the address for this visit, else the collection's saved one, else by hand.
  const savedSort: ItemSort = asItemSort(c.default_sort) ?? "position";
  const sort: ItemSort = asItemSort(params.sort) ?? savedSort;
  const pages = useInfiniteQuery(collectionPagesQuery(c.id, c.next ?? null, tag, data.token, params.sort ?? null));
  const allItems = useMemo(() => {
    const more = pages.data?.pages.flatMap((p) => p.items) ?? [];
    if (more.length === 0) return c.items;
    const seen = new Set(c.items.map((i) => i.id));
    return [...c.items, ...more.filter((i) => !seen.has(i.id) && seen.add(i.id))];
  }, [c.items, pages.data]);
  const hasMore = Boolean(c.next) && pages.hasNextPage !== false;
  // More is on its way: before the query's first answer, the route's cursor says so.
  const toCome = Boolean(c.next) && (!pages.data || pages.hasNextPage);
  // A small collection loads whole (plans/73): each page asks for the next as soon as it lands, without waiting for a scroll.
  const eager = c.item_count <= LOAD_WHOLE;
  useEffect(() => {
    if (eager && pages.data && pages.hasNextPage && !pages.isFetching && !pages.isError) void pages.fetchNextPage();
  }, [eager, pages]);
  // A drop shows at once (plans/52): the list as it was arranged lies over the loaded one until that changes.
  const [arranged, setArranged] = useState<{ over: Item[]; list: Item[] } | null>(null);
  const shownItems = arranged && arranged.over === allItems ? arranged.list : allItems;
  const items = useMemo(() => shownItems.filter((i) => (!typeFilter || typeKey(i.entity) === typeFilter) && (!markFilter || Boolean(i.marks?.[markFilter])) && (!tag || (i.tags ?? []).includes(tag))), [shownItems, typeFilter, markFilter, tag]);
  const filtered = Boolean(typeFilter || markFilter || tag);
  // One type across the list says it once, not on every row (plans/35): the whole collection's counts decide for the
  // unfiltered page, so a later page never changes the answer; a filter decides from what it leaves loaded.
  const shared = useMemo(() => (filtered ? sharedType(items.map((i) => i.entity)) : sharedType(c.types)), [filtered, items, c.types]);
  // The caption counts the collection; a filter counts what is loaded, open-ended while more may come, and names the type those share.
  const counted = filtered ? `${countOf({ type: c.type ?? shared }, items.length)}${hasMore ? "+" : ""}` : countOf(c, c.item_count);
  // The view settings (plans/20) change the page at once and last for this visit; the owner can keep them as the collection's own.
  const [override, setOverride] = useState<Partial<Display> | null>(null);
  const [forId, setForId] = useState(c.id);
  if (forId !== c.id) {
    setForId(c.id);
    setOverride(null);
  }
  const display: Display = { ...displayFor(c), ...(override ?? {}) };
  // A color-sensitive collection sets its page, and the things opened in it, on the neutral background (plans/71).
  useEffect(() => (display.surface === "neutral" ? holdNeutralPage() : undefined), [display.surface]);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const features = useMemo(() => placeFeatures(items), [items]);
  // What a many-mode renderer gets: every item with its bytes, in order.
  const renderItems = useMemo(() => items.filter((i) => i.entity.body).map((i) => ({ id: i.entity.id, body: i.entity.body!, title: i.entity.title ?? null, media_type: i.entity.media_type, subtype: i.entity.subtype ?? null, ...(i.entity.preview_url ? { preview: { url: i.entity.preview_url, hash: i.entity.preview_hash ?? null, width: i.entity.preview_width ?? null, height: i.entity.preview_height ?? null } } : {}) })), [items]);
  // The declared type decides first (plans/42): an empty Places collection opens on a map.
  const many = useMemo(() => (root?.renderOrigin ? manyEntryFor(items, { item_type: c.item_type, item_subtype: c.item_subtype }) : null), [items, root?.renderOrigin, c.item_type, c.item_subtype]);
  const view: View = asView(params.view) ?? defaultView(c, many, display);
  const canEdit = c.role === "edit" || c.role === "admin";
  const admin = c.role === "admin";
  // Sections (plans/30): with more than one, each draws its header and its things its own way; with one, the page is as it was.
  const sections = sectionsOf(c);
  // Sections draw in hand order only; a sort runs across the whole collection as one list.
  const sectioned = sections.length > 1 && !savedMode && sort === "position";
  const addDescription = admin && !savedMode && !sectioned && !c.description ? (
    // The press leaves the name's field open so the click lands; the click then saves the name and opens the description.
    <button type="button" className="label-small muted section-add-description" onMouseDown={(e) => e.preventDefault()} onClick={() => { (document.activeElement as HTMLElement | null)?.blur(); setDescribing(true); }}>Add a description</button>
  ) : undefined;
  const bySection = useMemo(() => {
    const map = new Map<string, Item[]>(sections.map((sec) => [sec.id, []]));
    for (const i of items) map.get(sectionOf(i, sections))!.push(i);
    return map;
  }, [items, sections]);
  // The things a section holds that haven't loaded yet (plans/73), drawn as placeholders so its space is there before they are.
  // Only unfiltered: a section's count is of all its things.
  const unloaded = (sec: Section, list: Item[]) => (toCome && !filtered ? Math.min(PLACEHOLDERS, Math.max(0, (sec.item_count ?? 0) - list.length)) : 0);
  // The first section still waiting is where loading has reached; the next page is asked for there, not under every placeholder below it.
  const frontier = sectioned ? (sections.find((sec) => unloaded(sec, bySection.get(sec.id) ?? []) > 0)?.id ?? null) : null;
  const writeSections = (next: Section[], remove?: { id: string; things: "move" | "remove"; to?: string | null }) =>
    editNow(
      { sections: next as Collection["sections"] },
      { sections: JSON.stringify(next.map(({ id, header, view: v, display: d, item_type, item_subtype }) => ({ id, header, view: v, display: d, item_type, item_subtype }))), ...(remove ? { remove_section: JSON.stringify(remove) } : {}) },
    );
  const addSection = (afterIndex: number) => {
    const next = [...sections];
    next.splice(afterIndex + 1, 0, { id: "", header: "## New section" });
    void writeSections(next);
  };
  const [removing, setRemoving] = useState<Section | null>(null);
  const own = me?.id === c.owner.id;
  const signedIn = Boolean(me);
  const collaborators = (data.acl?.grants ?? []).filter((g) => g.principal_kind === "person" && (g.role === "edit" || g.role === "admin")).map((g) => g.principal as { id: string; handle: string; display_name: string; avatar?: string | null }).filter(Boolean);

  const leave = (transition: boolean) => {
    setSelected(new Set());
    // The open item's dialog turns back into its thumbnail (ItemOverlay), which carries the name until the transition is done.
    // Back to the list where the reader left it.
    // The item's tab stays with the item (plans/67).
    const q = new URLSearchParams(search);
    q.delete("tab");
    void navigate(basePath + (q.size ? `?${q}` : ""), { viewTransition: transition && mode === "item", preventScrollReset: true });
    hero.release();
  };
  const close = () => leave(true);
  // A dialog dragged off the screen has already left; growing back into its thumbnail would start from below the screen.
  const dismiss = () => leave(false);
  // The open item's thumbnail never carries the name while its dialog does: one element per name per snapshot.
  const heroId = useHero();
  const openSegment = (matches.find((m) => (m.params as { entityId?: string }).entityId)?.params as { entityId?: string } | undefined)?.entityId;
  const openId = openSegment ? idOfSegment(openSegment) : null;
  const heroFor = (i: Item) => (i.entity.id === openId ? "none" : heroId === i.entity.id ? "hero" : "auto");
  // Opening an item shows what this list already holds, with no call (plans/17).
  useEffect(() => rememberItems(items), [items]);
  const ctx: CollectionContext = { data, items, view, selected, setSelected, collections, close, dismiss };
  // What an embedding host is told (plans/67): the collection, narrowed as shown, and its first things in the order shown.
  const narrowedBy = [tag ? `#${tag}` : null, typeFilter ? typeMeta({ media_type: typeFilter.split(";")[0]!, subtype: typeFilter.split(";")[1] || null }).plural : null, markFilter ? MARK_NAMES[markFilter] : null];
  const inOrder = sectioned ? sections.flatMap((sec) => bySection.get(sec.id) ?? []) : items;
  useEmbedContext(collectionView({ id: c.id, name: c.title, saved: savedMode }, inOrder.slice(0, 19).map((i) => ({ id: i.id, name: i.entity.title ?? typeMeta(i.entity).label })), narrowedBy));
  const setView = (v: View) => {
    const view = v === defaultView(c, many, display) ? undefined : v;
    void setSearch({ search: (prev: Record<string, unknown>) => ({ ...prev, view }), replace: true } as never);
  };
  const setSort = (o: ItemSort) => {
    const next = o === savedSort ? undefined : o;
    void setSearch({ search: (prev: Record<string, unknown>) => ({ ...prev, sort: next }), replace: true, resetScroll: false } as never);
  };
  // Reordering is by hand, whatever the page was sorted by.
  const reorderSearch = (() => {
    const q = new URLSearchParams(search);
    if (savedSort === "position") q.delete("sort");
    else q.set("sort", "position");
    const s = q.toString();
    return s ? `?${s}` : "";
  })();
  const itemPath = (i: Item) => `${itemPathIn(basePath, i.entity)}${search}`;
  // A renderer names the thing by id; the address carries its title too (plans/68).
  const selectPath = (id: string) => `${itemPathIn(basePath, items.find((i) => i.entity.id === id)?.entity ?? { id })}${search}`;
  // The address each item is sent at (lib/share.ts): none in Saved, which only its owner can open.
  const shareUrlOf = (item: Item) => (savedMode ? null : itemShareUrl({ canonical: data.canonical, collectionId: c.id, collectionTitle: c.title, entityId: item.entity.id, title: item.entity.title, link: data.acl?.link, token: data.token }));
  const menuFor = (item: Item) => () => itemEntries({ item, collection: c, to: itemPath(item), canEdit: c.role === "edit" || c.role === "admin", signedIn: Boolean(me), collections, admin, canRerank: canRank && item.my_score != null, viewerId: me?.id ?? null, shareUrl: shareUrlOf(item) }, menuDeps);
  const selecting = mode === "select";
  const reordering = mode === "reorder";
  // Rank (plans/54) needs one type across the collection; anyone who can comment ranks it for themselves, and sorting by rank asks this or that.
  const rankable = !savedMode && Boolean(c.item_type || (shared && c.type));
  const ranking = rankable && isRank(sort);
  const canRank = ranking && signedIn && (c.role === "comment" || canEdit);
  const owner = c.owner.display_name || `@${c.owner.handle}`;
  const everyoneRank = signedIn && c.visibility !== "private" && (c.role === "comment" || canEdit);
  const sortOptions: [ItemSort, string][] = [
    ...ITEM_SORTS,
    ...(rankable
      ? ([
          ...(signedIn ? [["rank_mine", "Ranked by me"] as [ItemSort, string]] : []),
          ...(own ? [] : [["rank_owner", `Ranked by ${owner}`] as [ItemSort, string]]),
          // Everyone's (plans/62 decision 7b): on a shared collection, for those who can rank in it, with how many have.
          ...(everyoneRank ? [["rank_everyone", c.rankers?.length ? `Ranked by everyone (${c.rankers.length} ${c.rankers.length === 1 ? "person" : "people"})` : "Ranked by everyone"] as [ItemSort, string]] : []),
          ...(c.rankers ?? []).filter((p) => p.id !== c.owner.id && p.id !== me?.id).map((p) => [`rank@${p.handle}`, `Ranked by ${p.display_name || `@${p.handle}`}`] as [ItemSort, string]),
        ] as [ItemSort, string][])
      : []),
  ];
  // The owner's own ranking is "mine" to them; "rank" alone is the owner's.
  const shownSort: ItemSort = own && (sort === "rank" || sort === "rank_owner") ? "rank_mine" : sort === "rank" ? "rank_owner" : sort;

  // Drag and drop (plans/52). A section as the API names it: null for the first, the default.
  const dnd = useDnd();
  const apiSection = (i: Item): string | null => {
    if (!sectioned) return i.section ?? null;
    const id = sectionOf(i, sections);
    return id === sections[0]!.id ? null : id;
  };
  const sectionName = (section: string | null | undefined) => {
    const sec = section ? sections.find((s) => s.id === section) : null;
    return sec ? splitHeader(sec.header ?? null).title || c.title : c.title;
  };
  // Drops beside things reorder only in hand order, in a view that shows hand order.
  const canReorder = canEdit && sort === "position";
  const itemDnd = (axis: ItemDndContext["axis"]): ItemDndContext | null =>
    signedIn
      ? {
          collection: c,
          canEdit,
          reorder: canReorder,
          carried: (item) => (selecting && selected.has(item.id) ? items.filter((i) => selected.has(i.id)) : [item]),
          pathFor: itemPath,
          sectionOf: apiSection,
          spotsOf: (list) => spotsOf(shownItems, list.map((i) => i.id), apiSection),
          axis,
        }
      : null;
  // Moving one thing within its section from its menu: the stack view's way to reorder, where the things drawn keep the pointer (plans/52).
  const moveOne = (item: Item, to: "up" | "down" | "top" | "bottom") => {
    const section = apiSection(item);
    const order = shownItems.filter((i) => apiSection(i) === section).map((i) => i.id);
    const at = order.indexOf(item.id);
    const rest = order.filter((id) => id !== item.id);
    const after = to === "top" ? null : to === "bottom" ? (rest[rest.length - 1] ?? null) : to === "up" ? (order[at - 2] ?? null) : (order[at + 1] ?? null);
    const was = spotsOf(shownItems, [item.id], apiSection);
    setArranged({ over: allItems, list: arrange(allItems, [item.id], after, section, (i) => apiSection(i) === section) });
    moveWithin(c.id, [item.id], section, after, was).then(
      (undo) => {
        dnd?.refresh();
        dnd?.announce(`Moved ${item.entity.title ?? "it"}`, undo);
      },
      (e: Error) => {
        setArranged(null);
        dnd?.announce(`Could not move it: ${e.message}`);
      },
    );
  };
  // The stack's menu: the same as any thing's, with moving up and down beside Move to… where it can be reordered.
  // Hearts on a stacked thing's parts (a Recast's castings), for those who may comment (plans/61).
  const stackReact = { collectionId: c.id, canReact: Boolean(me) && c.role !== "view" };
  const stackMenu = (item: Item) => (): MenuEntry[] => {
    const entries = menuFor(item)();
    if (!canReorder) return entries;
    const at = entries.findIndex((m) => typeof m === "object" && "label" in m && m.label === "Move to…");
    const moves = moveEntries(item);
    if (at < 0) return [...entries, "separator", ...moves];
    return [...entries.slice(0, at + 1), ...moves, ...entries.slice(at + 1)];
  };
  const moveEntries = (item: Item): MenuEntry[] => {
    const order = shownItems.filter((i) => apiSection(i) === apiSection(item));
    const at = order.findIndex((i) => i.id === item.id);
    const first = at === 0;
    const last = at === order.length - 1;
    return [
      { label: "Move up", icon: "move-up", disabled: first, onSelect: () => moveOne(item, "up") },
      { label: "Move down", icon: "move-down", disabled: last, onSelect: () => moveOne(item, "down") },
      ...(order.length > 2 ? [{ label: "To the top", disabled: first, onSelect: () => moveOne(item, "top") }, { label: "To the bottom", disabled: last, onSelect: () => moveOne(item, "bottom") }] : []),
    ];
  };
  const listDrop = (section: string | null | undefined) => (signedIn ? { kind: "section" as const, collectionId: c.id, section, canEdit } : null);
  const onItems = ({ dragged, effect, section, overId, edge }: { dragged: Dragged; effect: Effect; section: string | null; overId: string | null; edge: Edge | null }) => {
    if (!dnd) return;
    const ids = dragged.itemIds;
    const order = shownItems.filter((i) => apiSection(i) === section).map((i) => i.id);
    const rest = order.filter((id) => !ids.includes(id));
    const after = overId ? anchorFor(order, overId, edge === "top" || edge === "left" ? "before" : "after", ids) : (rest[rest.length - 1] ?? null);
    const names = dragged.titles ?? [];
    const fail = (e: Error) => {
      setArranged(null);
      dnd.announce(`Could not move it: ${e.message}`);
    };
    if (dragged.collectionId === c.id) {
      const inOrder = shownItems.filter((i) => ids.includes(i.id)).map((i) => i.id);
      const was = spotsOf(shownItems, inOrder, apiSection);
      // Dropped where it already was: nothing to do.
      if (was.every((s, k) => s.section === section && s.after === (k === 0 ? after : inOrder[k - 1]))) return;
      setArranged({ over: allItems, list: arrange(allItems, inOrder, after, section, (i) => apiSection(i) === section) });
      const changedSection = was.some((s) => s.section !== section);
      moveWithin(c.id, inOrder, section, after, was).then((undo) => {
        dnd.refresh();
        dnd.announce(changedSection ? dropMessage("move", names, sectionName(section)) : `Moved ${names.length === 1 ? names[0] : `${names.length} things`}`, undo);
      }, fail);
      return;
    }
    transfer(effect, dragged.collectionId, ids, c.id, { section, after }, dragged.spots).then((done) => {
      dnd.refresh();
      dnd.announce(dropMessage(effect, names, sectioned ? sectionName(section) : c.title), done.undo);
    }, fail);
  };
  useCollectionDrops({ collection: c, onItems, sectionName: (s) => (sectioned ? sectionName(s) : c.title) });

  // The clipboard (plans/52): ⌘C and ⌘X write what a drag writes, and ⌘V takes in what a drop takes, into the section in view. A field keeps its own.
  const [cutIds, setCutIds] = useState<string[]>([]);
  const clip = useRef({ items, selecting, selected, canEdit, onItems, sectioned });
  useEffect(() => {
    clip.current = { items, selecting, selected, canEdit, onItems, sectioned };
  });
  useEffect(() => {
    if (!signedIn || !dnd) return;
    const inField = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const chosen = () => {
      const { items, selecting, selected } = clip.current;
      if (selecting && selected.size) return items.filter((i) => selected.has(i.id));
      const id = document.activeElement?.closest("[data-item-id]")?.getAttribute("data-item-id");
      return id ? items.filter((i) => i.id === id) : [];
    };
    const sectionInView = (): { section: string | null; el: HTMLElement | null } => {
      if (!clip.current.sectioned) return { section: null, el: document.querySelector<HTMLElement>("main h1") };
      const all = [...document.querySelectorAll<HTMLElement>("[data-section]")];
      const seen = all.filter((el) => el.getBoundingClientRect().top < window.innerHeight / 2);
      const el = seen[seen.length - 1] ?? all[0] ?? null;
      return { section: el?.dataset.section || null, el };
    };
    const write = (e: ClipboardEvent, cut: boolean) => {
      if (inField(e.target) || !(window.getSelection()?.isCollapsed ?? true) || !e.clipboardData) return;
      const list = chosen();
      if (!list.length) return;
      e.preventDefault();
      const out = outgoing(list, { origin: window.location.origin, pathFor: itemPath, source: { collectionId: c.id, saved: c.kind === "saved", canEdit: clip.current.canEdit } });
      for (const [type, value] of Object.entries(out)) e.clipboardData.setData(type, value);
      if (cut && clip.current.canEdit) {
        clipboardCut.set({ collectionId: c.id, itemIds: list.map((i) => i.id) });
        setCutIds(list.map((i) => i.id));
        dnd.announce(`Cut ${list.length === 1 ? (list[0]!.entity.title ?? "it") : `${list.length} things`}. Paste in another collection to move ${list.length === 1 ? "it" : "them"}.`);
      } else {
        dnd.announce(`Copied ${list.length === 1 ? (list[0]!.entity.title ?? "it") : `${list.length} things`}`);
      }
    };
    const onCopy = (e: ClipboardEvent) => write(e, false);
    const onCut = (e: ClipboardEvent) => write(e, true);
    const onPaste = (e: ClipboardEvent) => {
      if (inField(e.target) || e.defaultPrevented || !clip.current.canEdit || !e.clipboardData) return;
      const data = e.clipboardData;
      const what = incoming((type) => data.getData(type) || null, Array.from(data.files), window.location.origin);
      if (!what) return;
      e.preventDefault();
      const { section, el } = sectionInView();
      if (what.kind === "menagerie") {
        const d = what.dragged;
        const held = clipboardCut.get();
        const cut = Boolean(held && held.collectionId === d.collectionId && held.itemIds.join() === d.itemIds.join());
        if (d.collectionId === c.id) return void dnd.announce(cut ? "Paste in another collection to move it" : "Already here");
        clip.current.onItems({ dragged: d, effect: cut ? "move" : "copy", section, overId: null, edge: null });
        if (cut) clipboardCut.set(null);
        return;
      }
      void takeIn(dnd, what, c, section, el ?? document.body, { altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, button: 0, buttons: 0, clientX: 0, clientY: 0, pageX: 0, pageY: 0 }, clip.current.sectioned ? sectionName(section) : c.title).catch((err: Error) => dnd.announce(`Could not paste it: ${err.message}`));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && clipboardCut.get()?.collectionId === c.id) {
        clipboardCut.set(null);
        setCutIds([]);
      }
    };
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCut);
    document.addEventListener("paste", onPaste);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCut);
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, dnd, c.id, c.kind]);
  // What was cut stays dimmed until it's pasted elsewhere (and the list reloads without it) or Esc.
  const cutShown = cutIds.filter((id) => items.some((i) => i.id === id));
  const showsMany = view === "many" && many !== null && (items.length > 0 || Boolean(c.item_type)) && !reordering && !sectioned;
  // Wide screens: the map stands at the page's right edge the full height of the window, and the band's buttons move over for it;
  // or, when the collection says so, above the list as on a phone (plans/53).
  const manySide = showsMany && display.pane !== "top";
  const sidebar = !savedMode && commentsOpen;
  useEffect(() => {
    const h = document.documentElement;
    h.classList.toggle("has-side-pane", manySide || sidebar);
    h.classList.toggle("side-pane-wide", manySide && mapExpanded && !sidebar);
    h.classList.toggle("side-pane-narrow", sidebar);
    return () => h.classList.remove("has-side-pane", "side-pane-wide", "side-pane-narrow");
  }, [manySide, mapExpanded, sidebar]);
  const viewChoices: ViewChoice[] = [
    { value: "list", label: "List", icon: "list" },
    { value: "grid", label: "Grid", icon: "grid" },
    { value: "stack", label: "Stack", icon: "text" },
    ...(many ? [{ value: "many" as const, label: many.many?.label ?? "All", icon: (many.many?.icon ?? "grid") as IconName }] : []),
  ];
  // The chosen cover's name for the collection's settings (plans/51); null while the mosaic stands.
  const coverItem = c.cover_item_id ? items.find((i) => i.id === c.cover_item_id) : undefined;
  const coverName = c.cover_item_id ? ((coverItem && describeEntity(coverItem.entity).title) ?? "The chosen item") : null;
  const defaultsKey = JSON.stringify({ view, display, sort });
  const saveDefaults = () => {
    // One person's ranking isn't a default; the owner's is what it stands for.
    void act.submit({ intent: "edit", default_view: view, default_sort: sort.startsWith("rank@") ? "rank_owner" : sort, display_fields: "1", display_preview: display.preview, display_align: display.align, display_frame: display.frame ? "on" : "off", display_caption: display.caption, display_ratio: display.ratio, display_size: display.size, display_pane: display.pane, display_surface: display.surface });
    setSavedKey(defaultsKey);
  };

  // The view's settings as the page's button gives them and, on a phone, as the More menu does.
  const viewSettings = { view, views: viewChoices, onView: setView, sort: { value: shownSort, options: sortOptions, onSort: setSort }, display, onDisplay: (patch: Partial<Display>) => setOverride((o) => ({ ...(o ?? {}), ...patch })), canSave: admin && !savedMode, onSave: saveDefaults, saved: savedKey === defaultsKey, onReset: () => { setOverride(null); setSort(savedSort); } };
  // The header's words. The band has room for all of them; a phone's row keeps the count (and whose it is, when not the
  // viewer's) on one line, and the More menu's status line says the rest.
  const kindWord = savedMode ? null : (KIND_LABEL[c.kind] ?? "Collection");
  const audience = !savedMode && c.visibility && c.visibility !== "private" ? c.visibility[0]!.toUpperCase() + c.visibility.slice(1) : null;
  const sharedBy = !own ? `Shared by ${owner}` : null;
  const updated = `Updated ${timeAgo(c.updated_at)}`;
  // The collection's tags (plans/20): a menu beside the view's button, or on a phone a submenu of the More menu.
  const tags = c.tags ?? [];

  return (
    <main className="page h-feed">
      {cutShown.length > 0 && <style>{`${cutShown.map((id) => `[data-item-id="${id}"]`).join(", ")} { opacity: 0.4; }`}</style>}
      {/* Modes render their own bar at the top of the page */}
      {(selecting || reordering) && <CollectionCtx.Provider value={ctx}><Outlet /></CollectionCtx.Provider>}

      {/* The band keeps the view's title with a way back; beside it the counts and details; at its end the actions. */}
      <PageHeader
        caption={
          <>
            {kindWord ? `${kindWord} · ${counted}` : counted}
            <br />
            {[sharedBy, audience].filter(Boolean).map((bit) => `${bit} · `).join("")}
            {savedMode ? updated : <ActivityPopover collectionId={c.id} token={data.token} label={updated} />}
          </>
        }
        brief={own || savedMode ? counted : `${counted} · ${owner}`}
        actions={
          <PageActions
            before={
              <>
                {collaborators.length > 0 && (admin && !savedMode
                  ? <Link to={`${basePath}/share${search}`} className="band-people rounded-full" aria-label="Who has access" title="Who has access" viewTransition><AvatarGroup people={collaborators} size={28} /></Link>
                  : <span className="band-people"><AvatarGroup people={collaborators} size={28} /></span>)}
                {!signedIn && <SignIn next={basePath} className="btn btn-filled mr-2">Sign in to save</SignIn>}
              </>
            }
            add={canEdit ? <AddPopover collection={c} collections={collections} /> : undefined}
            comment={!savedMode ? (
              <>
              {/* The collection's own heart (plans/61): anyone who can see it, makers too. */}
              {(signedIn || (c.reactions?.total ?? 0) > 0) && <Heart collectionId={c.id} target={{ collection: c.id }} reactions={c.reactions} canReact={signedIn} variant="band" />}
              {/* Under 360 pixels the row has no room for it; the menu's Comments row stands in. */}
              <button type="button" className="band-action band-comment fold-360" aria-label={comments > 0 ? `${comments} ${comments === 1 ? "comment" : "comments"}` : "Comment"} title="Comments" aria-pressed={commentsOpen} onClick={() => setCommentsOpen((v) => !v)}>
                <Icon name="comment" />{comments > 0 && <span className="band-count">{comments}</span>}
              </button>
              </>
            ) : undefined}
            shareTo={admin && !savedMode ? `${basePath}/share${search}` : undefined}
            shareCount={data.acl?.requests?.length ?? 0}
            crowded={collaborators.length > 1 || !signedIn}
            status={<MenuStatus className="unfold-640" lines={[[kindWord, audience, counted].filter(Boolean).join(" · "), [sharedBy, updated].filter(Boolean).join(" · ")]} />}
          >
            {/* On a phone the view's button has no row of its own: the view and the order are rows here, and the rest of its settings a submenu. */}
            {!selecting && !reordering && (
              <>
                <ViewSettings {...viewSettings} part="primary" rowClassName="unfold-640" />
                <Submenu icon="image" label="Display" className="unfold-640"><ViewSettings {...viewSettings} part="display" /></Submenu>
                {tags.length > 0 && <Submenu icon="tag" label="Tags" value={tag ? `#${tag}` : undefined} className="unfold-640"><TagOptions tags={tags} current={tag} /></Submenu>}
                <MenuSeparator className="unfold-640" />
              </>
            )}
            {signedIn && !own && !savedMode && (
              <act.Form><input type="hidden" name="intent" value="follow" /><input type="hidden" name="on" value="1" /><MenuItem icon="rss" type="submit">Follow</MenuItem></act.Form>
            )}
            {canEdit && items.length > 1 && <MenuItem icon="select" onClick={() => navigate(`${basePath}/select${search}`)}>Select</MenuItem>}
            {canEdit && c.kind !== "ranked" && items.length > 1 && <MenuItem icon="reorder" onClick={() => navigate(`${basePath}/reorder${reorderSearch}`)}>Reorder</MenuItem>}
            {!savedMode && <MenuItem icon="comment" onClick={() => setCommentsOpen((v) => !v)}>{commentsOpen ? "Hide comments" : comments > 0 ? `Comments (${comments})` : "Comments"}</MenuItem>}
            {/* The band's caption opens the changes from "Updated …"; the phone's has no room for that, so they open from here. */}
            {!savedMode && <MenuItem icon="history" className="unfold-640" onClick={() => setChangesOpen(true)}>Recent changes</MenuItem>}
            {signedIn && <act.Form><input type="hidden" name="intent" value="duplicate" /><MenuItem icon="copy" type="submit">Duplicate</MenuItem></act.Form>}
            <Submenu icon="download" label="Export">
              <MenuLink icon="code" href={`/api/collections/${c.id}/export?format=json${data.token ? `&token=${encodeURIComponent(data.token)}` : ""}`}>JSON</MenuLink>
              {features.length > 0 && <MenuLink icon="map" href={`/api/collections/${c.id}/export?format=geojson${data.token ? `&token=${encodeURIComponent(data.token)}` : ""}`}>GeoJSON</MenuLink>}
              {!savedMode && <MenuLink icon="text" href={`/api/collections/${c.id}/export?format=markdown${data.token ? `&token=${encodeURIComponent(data.token)}` : ""}`}>Markdown</MenuLink>}
            </Submenu>
            {admin && !savedMode && c.kind !== "ranked" && <MenuItem icon="reorder" onClick={() => addSection(sections.length - 1)}>Add a section</MenuItem>}
            {admin && !savedMode && <MenuItem icon="tune" onClick={() => setEditing(true)}>Details</MenuItem>}
            {admin && !savedMode && <MenuItem icon="delete" danger onClick={() => void act.submit({ intent: "delete" })}>Delete collection</MenuItem>}
          </PageActions>
        }
      />
      {savedMode ? (
        <h1 className="sr-only">Saved</h1>
      ) : (
        !selecting && !reordering && (
          <InlineEdit as="h1" className="p-name title-sans mb-3 text-[34px] leading-[1.1] compact:text-[44px]" value={c.title} canEdit={admin && !savedMode} label="Name" maxLength={80} aside={addDescription} onSave={(title) => void editNow({ title }, { title })} />
        )
      )}

      {!selecting && !reordering && (
        <>
          {/* The owner's words about the collection lead the page. */}
          {/* The description, with the view switches at its right end. */}
          <div className="flex items-start gap-4">
            {sectioned ? (
              <p className="p-summary sr-only">{c.description}</p>
            ) : c.description || describing ? (
              <InlineEdit as="p" className="p-summary margin-note large measure grow" value={c.description ?? ""} placeholder="Add a description" canEdit={admin && !savedMode} multiline label="Description" maxLength={280} autoEdit={describing} onClose={() => setDescribing(false)} onSave={(description) => void editNow({ description }, { description })} />
            ) : null}
            {(sectioned || !(c.description || describing)) && <span className="grow" />}
            {/* From 640 up; a phone has these in the More menu, so the button never sits on a line by itself. */}
            <div className="-mr-2 hidden flex-none items-center expanded:flex" role="group" aria-label="View">
              {tags.length > 0 && <TagMenu tags={tags} current={tag} />}
              <Menu trigger={<><Icon name={viewChoices.find((v) => v.value === view)?.icon ?? "tune"} /><Icon name="down" className="!h-4 !w-4" /></>} label="View settings" triggerClassName="btn btn-icon view-trigger">
                <ViewSettings {...viewSettings} />
              </Menu>
            </div>
          </div>
          {act.error && <p className="body-medium text-error mt-3">{act.error}</p>}
        </>
      )}

      {chips}
      {/* A phone picks a tag from the More menu, so the chosen one shows here, with a tap to clear it. */}
      {!selecting && !reordering && tag && <TagClear tag={tag} />}

      {!selecting && !reordering && canRank && <div className="mt-6"><RankCompare key={c.id} collectionId={c.id} /></div>}

      <div className="mt-6">
        {/* Without sections, the whole list takes drops at its end (plans/52). */}
        <DropSection as="div" className="min-w-0 grow" data={!sectioned && !reordering ? listDrop(sections.length > 1 ? undefined : null) : null}>
          {items.length === 0 && !sectioned && !showsMany ? (
            <EmptyState savedMode={savedMode} canEdit={canEdit} basePath={basePath} />
          ) : reordering ? (
            <ReorderList key={items.map((i) => i.id).join(",")} items={items} collectionId={c.id} sections={sectioned ? sections : null} />
          ) : sectioned ? (
            <div className="flex flex-col gap-10">
              {sections.map((sec, idx) => {
                const list = bySection.get(sec.id) ?? [];
                const waiting = unloaded(sec, list);
                // The default section with nothing in it and nothing to say steps aside for the real ones. In hand order its things come
                // first, so an empty first page means empty; in another order its things may be on a page not yet loaded, so only all of them can tell.
                if (idx === 0 && list.length === 0 && waiting === 0 && !sec.header?.trim() && (sort === "position" || !hasMore)) return null;
                // The section's own many (plans/30): decided from its things, under its declared type or the collection's.
                const secMany = root?.renderOrigin ? manyEntryFor(list, sec.item_type ? sec : c) : null;
                // Its own view, else the one chosen for the page, else its many when it has one, as the page's is.
                const want = asView(sec.view) ?? (asView(params.view) ? view : secMany ? "many" : view);
                const secView: SectionView = want === "many" ? (secMany ? "many" : "list") : want === "stack" || want === "grid" ? want : "list";
                const secDisplay: Display = { ...display, ...(sec.display ?? {}), view: display.view };
                // The things still to come stand in the section's own grid or list, after the loaded ones, so nothing moves when they arrive.
                const nearMore = sec.id === frontier ? () => { if (pages.hasNextPage && !pages.isFetchingNextPage) void pages.fetchNextPage(); } : undefined;
                const cardsToCome = Array.from({ length: waiting }, (_, i) => <ItemCardPlaceholder key={`to-come-${i}`} display={secDisplay} onNear={i === 0 ? nearMore : undefined} />);
                const rowsToCome = Array.from({ length: waiting }, (_, i) => <ItemRowPlaceholder key={`to-come-${i}`} onNear={i === 0 ? nearMore : undefined} />);
                // A section is its own list (plans/35): one type across it is said once under the header, and its rows leave it out.
                const secShared = sharedType(list.map((i) => i.entity));
                const setSecView = (v: View) => void writeSections(sections.map((x, i) => (i === idx ? { ...x, view: v } : x)));
                return (
                  <DropSection key={sec.id || "default"} data={listDrop(idx === 0 ? null : sec.id)} data-section={idx === 0 ? "" : sec.id} id={anchorOf(sec)} className={`section ${list.length === 0 && waiting === 0 ? "section-empty" : ""}`} aria-label={sec.header ? undefined : `Section ${idx + 1}`}>
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 grow">
                        {idx === 0 ? (
                          <InlineEdit as="div" className="section-header measure" value={sec.header ?? ""} placeholder="Add a description" canEdit={admin} multiline label="Section header" maxLength={20000} render={(md) => <Markdown text={md} />} onSave={(header) => void writeSections(sections.map((x, i) => (i === idx ? { ...x, header: header || null } : x)))} />
                        ) : (
                          <SectionHeading header={sec.header ?? null} canEdit={admin} room={list.length > 0} onSave={(header) => void writeSections(sections.map((x, i) => (i === idx ? { ...x, header } : x)))} />
                        )}
                      </div>
                      <SectionMenu
                        anchor={anchorOf(sec)}
                        canEdit={canEdit}
                        admin={admin}
                        collection={c}
                        collections={collections}
                        section={idx === 0 ? null : sec.id}
                        items={
                          admin ? (
                            <>
                              <MenuSeparator />
                              <MenuRadio label="View" value={secView} options={sectionViews(secMany).map((v) => ({ value: v.value, label: v.label, icon: v.icon, hint: secView === v.value && !sec.view ? "page's" : undefined }))} onChange={setSecView} />
                              <MenuSeparator />
                              <MenuItem icon="add" onClick={() => addSection(idx)}>Add a section below</MenuItem>
                              <Submenu icon="move" label="Move">
                                <MenuItem icon="move-up" disabled={idx === 0} onClick={() => void writeSections(moveIn(sections, idx, idx - 1))}>Up</MenuItem>
                                <MenuItem icon="move-down" disabled={idx === sections.length - 1} onClick={() => void writeSections(moveIn(sections, idx, idx + 1))}>Down</MenuItem>
                                {sections.length > 2 && <MenuSeparator />}
                                {sections.length > 2 && <MenuItem disabled={idx === 0} onClick={() => void writeSections(moveIn(sections, idx, 0))}>To the top</MenuItem>}
                                {sections.length > 2 && <MenuItem disabled={idx === sections.length - 1} onClick={() => void writeSections(moveIn(sections, idx, sections.length - 1))}>To the bottom</MenuItem>}
                              </Submenu>
                              {idx > 0 && <MenuItem icon="delete" danger onClick={() => (list.length > 0 || c.item_count > items.length ? setRemoving(sec) : void writeSections(sections.filter((x) => x.id !== sec.id)))}>Remove section</MenuItem>}
                            </>
                          ) : null
                        }
                      />
                    </div>
                    {list.length === 0 && waiting === 0 ? null : secView === "grid" ? (
                      <ItemGrid className="mt-4" size={secDisplay.size}>
                        {list.map((item) => (
                          <li key={item.id}><ItemCard item={item} to={itemPath(item)} cover={item.id === c.cover_item_id} selecting={selecting} selected={selected.has(item.id)} onSelect={() => toggle(selected, setSelected, item.id)} menu={menuFor(item)} hero={heroFor(item)} display={secDisplay} showType={!secShared} dnd={itemDnd("horizontal")} /></li>
                        ))}
                        {cardsToCome}
                      </ItemGrid>
                    ) : secView === "stack" ? (
                      <>
                        <StackList items={list} itemPath={itemPath} showType={!secShared} frame={secDisplay.frame} menuFor={stackMenu} react={stackReact} shareUrlOf={shareUrlOf} />
                        {waiting > 0 && <ol className="mt-2 flex flex-col">{rowsToCome}</ol>}
                      </>
                    ) : secView === "many" ? (
                      <div className="section-many mt-4">
                        {/* A map keeps the page's box for it; a wall or a tray of cards is as tall as it draws. */}
                        <div className={secMany!.script === "/r/map.js" ? "many-pane" : "many-flow"}>
                          <Renderer entity={{ id: c.id, media_type: list[0]!.entity.media_type, subtype: list[0]!.entity.subtype ?? null, title: sec.header ?? c.title }} mode="many" items={renderItems.filter((r) => list.some((i) => i.entity.id === r.id))} height={secMany!.script === "/r/map.js" ? "100%" : undefined} className={secMany!.script === "/r/map.js" ? "[height:100%]" : ""} focus={list.some((i) => i.entity.id === pointed) ? pointed : null} onMessage={(m) => { if (m.select) navigate(selectPath(m.select), { preventScrollReset: true }); }} />
                        </div>
                        <ol className="mt-2 flex flex-col">
                          {list.map((item) => <ItemListRow key={item.id} item={item} to={itemPath(item)} cover={item.id === c.cover_item_id} selecting={selecting} selected={selected.has(item.id)} onSelect={() => toggle(selected, setSelected, item.id)} menu={menuFor(item)} hero={heroFor(item)} onPoint={setPointed} showType={!secShared} dnd={itemDnd("vertical")} />)}
                          {rowsToCome}
                        </ol>
                      </div>
                    ) : (
                      <ol className="mt-2 flex flex-col">
                        {list.map((item) => <ItemListRow key={item.id} item={item} to={itemPath(item)} cover={item.id === c.cover_item_id} selecting={selecting} selected={selected.has(item.id)} onSelect={() => toggle(selected, setSelected, item.id)} menu={menuFor(item)} hero={heroFor(item)} showType={!secShared} dnd={itemDnd("vertical")} />)}
                        {rowsToCome}
                      </ol>
                    )}
                    {sec.id === frontier && <LoadMore hasMore={hasMore} busy={pages.isFetchingNextPage} onMore={() => void pages.fetchNextPage()} label={`More ${countOf(c, 2).replace(/^2 /, "")}`} />}
                  </DropSection>
                );
              })}
              {admin && <button type="button" className="btn btn-text self-start" onClick={() => addSection(sections.length - 1)}><Icon name="add" />Add a section</button>}
            </div>
          ) : view === "stack" ? (
            <StackList items={items} itemPath={itemPath} showType={!shared} frame={display.frame} menuFor={stackMenu} react={stackReact} shareUrlOf={shareUrlOf} />
          ) : view === "grid" ? (
            <ItemGrid size={display.size}>
              {items.map((item) => (
                <li key={item.id}><ItemCard item={item} to={itemPath(item)} cover={item.id === c.cover_item_id} selecting={selecting} selected={selected.has(item.id)} onSelect={() => toggle(selected, setSelected, item.id)} menu={menuFor(item)} hero={heroFor(item)} display={display} showType={!shared} dnd={itemDnd("horizontal")} /></li>
              ))}
            </ItemGrid>
          ) : showsMany ? (
            <div className={`many-split ${manySide ? "side" : "top"}${mapExpanded ? " expanded" : ""}`}>
              <div className="many-side">
                <div className="many-pane" ref={pane}>
                  <Renderer entity={{ id: c.id, media_type: renderItems[0]?.media_type ?? c.item_type!, subtype: renderItems[0]?.subtype ?? c.item_subtype ?? null, title: c.title }} mode="many" items={renderItems} height="100%" className="[height:100%]" focus={pointed} onMessage={(m) => { if (m.select) navigate(selectPath(m.select), { preventScrollReset: true }); }} />
                  {/* Wider beside the list, taller above it (plans/34): one button, neutral words. */}
                  <button type="button" className="btn btn-icon many-toggle" aria-label={mapExpanded ? "Smaller map" : "Bigger map"} title={mapExpanded ? "Smaller map" : "Bigger map"} onClick={toggleMap}><Icon name={mapExpanded ? "collapse" : "expand"} /></button>
                </div>
              </div>
              <div className="many-list min-w-0">
                {items.length === 0 && <EmptyState savedMode={savedMode} canEdit={canEdit} basePath={basePath} />}
                <ol className="flex flex-col">
                {items.map((item) => <ItemListRow key={item.id} item={item} to={itemPath(item)} cover={item.id === c.cover_item_id} selecting={selecting} selected={selected.has(item.id)} onSelect={() => toggle(selected, setSelected, item.id)} menu={menuFor(item)} hero={heroFor(item)} onPoint={setPointed} showType={!shared} dnd={itemDnd("vertical")} />)}
              </ol>
              </div>
            </div>
          ) : (
            <ol className="flex flex-col">
              {items.map((item, i) => (
                <ItemListRow key={item.id} item={item} to={itemPath(item)} cover={item.id === c.cover_item_id} selecting={selecting} selected={selected.has(item.id)} onSelect={() => toggle(selected, setSelected, item.id)} position={ranking && item.score != null ? i + 1 : undefined} menu={menuFor(item)} hero={heroFor(item)} showType={!shared} dnd={itemDnd("vertical")} />
              ))}
            </ol>
          )}
          {!reordering && !frontier && <LoadMore hasMore={hasMore} busy={pages.isFetchingNextPage} onMore={() => void pages.fetchNextPage()} label={`More ${countOf(c, 2).replace(/^2 /, "")}`} />}
        </DropSection>
        {!selecting && !reordering && <CollectionCtx.Provider value={ctx}><Outlet /></CollectionCtx.Provider>}
      </div>
      {sidebar && (
        <aside className="side-panel" aria-label="Comments">
          <div className="side-panel-head">
            <h2 className="title-medium">{comments > 0 ? `${comments} ${comments === 1 ? "comment" : "comments"}` : "Comments"}</h2>
            <button type="button" className="btn btn-icon" aria-label="Close comments" onClick={() => setCommentsOpen(false)}><Icon name="close" /></button>
          </div>
          <div className="side-panel-body">
            <Thread collectionId={c.id} token={data.token} canComment={Boolean(me) && c.role !== "view"} admin={admin} viewerId={me?.id ?? null} onCount={setCommentCount} />
          </div>
        </aside>
      )}

      {editing && (
        <Dialog title="Collection details" onClose={() => setEditing(false)}>
          {c.kind !== "saved" && (
            <CoverSetting collection={c} chosen={coverName}>
              {c.cover_item_id && (
                <act.Form onSubmit={() => setEditing(false)}>
                  <input type="hidden" name="intent" value="edit" />
                  <input type="hidden" name="use_mosaic" value="1" />
                  <button type="submit" className="btn btn-outlined" disabled={act.busy}>Use mosaic</button>
                </act.Form>
              )}
            </CoverSetting>
          )}
          <act.Form className="flex flex-col gap-4" onSubmit={() => setEditing(false)}>
            <input type="hidden" name="intent" value="edit" />
            <input type="hidden" name="was_slug" value={c.slug} />
            <div>
              <label className="field-label" htmlFor="edit-slug">Address</label>
              <div className="flex items-center gap-1 body-medium muted"><span>/@{c.owner.handle}/</span><input id="edit-slug" className="field" name="slug" defaultValue={c.slug} pattern="[a-z0-9][a-z0-9\\-]{0,78}[a-z0-9]|[a-z0-9]" /></div>
            </div>
            {c.kind !== "saved" && (
              <div>
                <label className="field-label" htmlFor="edit-type">Holds</label>
                <select id="edit-type" className="field" name="type" defaultValue={c.item_type ? typeKey({ media_type: c.item_type, subtype: c.item_subtype ?? null }) : ""}>
                  <option value="">{c.type && c.type_source === "items" ? `Anything (so far, ${typeMeta(c.type).plural.toLowerCase()})` : "Anything"}</option>
                  {TYPE_OPTIONS.map((t) => <option key={t.key} value={t.key}>{t.meta.plural}</option>)}
                </select>
              </div>
            )}
            {/* What ranking starts with (plans/54): a list of favourites implies liked, and the first question is skipped. */}
            {c.kind !== "saved" && (
              <div>
                <label className="field-label" htmlFor="edit-rank-tier">When ranking, everything here was</label>
                <select id="edit-rank-tier" className="field" name="rank_tier" defaultValue={c.rank_tier ?? ""}>
                  <option value="">Asked each time</option>
                  <option value="liked">Liked</option>
                  <option value="fine">Fine</option>
                  <option value="disliked">Not liked</option>
                </select>
              </div>
            )}
            <div className="flex justify-end gap-2"><button type="button" className="btn btn-text" onClick={() => setEditing(false)}>Cancel</button><button type="submit" className="btn btn-filled" disabled={act.busy}>Save</button></div>
          </act.Form>
        </Dialog>
      )}
      {changesOpen && (
        <Dialog title="Recent changes" onClose={() => setChangesOpen(false)}>
          <ActivityList collectionId={c.id} token={data.token} />
        </Dialog>
      )}
      {removing && (
        <RemoveSectionDialog section={removing} sections={sections} count={(bySection.get(removing.id) ?? []).length} onClose={() => setRemoving(null)} onChoose={(things, to) => { setRemoving(null); void writeSections(sections.filter((x) => x.id !== removing.id), { id: removing.id, things, to }); }} />
      )}
    </main>
  );
}

/**
 * The collection's picture in its settings (plans/51): the current cover, and
 * "Use mosaic" to clear a chosen one. Choosing one is the item menu's "Use as
 * thumbnail".
 */
function CoverSetting({ collection: c, chosen, children }: { collection: Collection; /** The chosen item's name, or null for the mosaic. */ chosen: string | null; children: ReactNode }) {
  return (
    <div className="cover-setting mb-4">
      <span className="field-label">Thumbnail</span>
      <div className="flex items-center gap-3">
        <CoverMosaic previews={c.previews} className="w-16 flex-none" />
        <p className="body-medium grow">{chosen !== null ? <><span className="font-medium">{chosen}</span>, chosen from its menu.</> : "A mosaic of the first things with pictures. Choose one from an item\u2019s menu with \u201cUse as thumbnail\u201d."}</p>
        {children}
      </div>
    </div>
  );
}

const KIND_LABEL: Record<string, string> = { list: "Collection", ranked: "Ranked collection", saved: "Saved" };


/** At most this many things, a small collection, load whole without a scroll (plans/73). */
const LOAD_WHOLE = 1000;
/** At most this many placeholders stand for one section's unloaded things (plans/73). */
const PLACEHOLDERS = 200;

/** A grid of things, coming in from its middle outwards when it first shows (lib/reveal.ts). */
function ItemGrid({ size, className = "", children }: { size: Display["size"]; className?: string; children: ReactNode }) {
  const ref = useReveal<HTMLUListElement>();
  return <ul ref={ref} className={`grid-cards ${className}`} data-size={size} data-reveal-on="">{children}</ul>;
}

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
      {canEdit && !savedMode && <AgentInvite what="collection" className="mt-2 max-w-md" />}
    </div>
  );
}

/**
 * A section's one control (plans/30): three dots, shown as the pointer comes
 * over the section (always, on a touch screen). Its menu copies the
 * section's link for anyone; for an editor it also adds into the section,
 * and for the admin it sets the section's view and place.
 */
function SectionMenu({ anchor, canEdit, admin, collection, collections, section, items }: { anchor: string; canEdit: boolean; admin: boolean; collection: CollectionSummary; collections: CollectionSummary[]; section: string | null; items: ReactNode }) {
  const [copied, setCopied] = useState(false);
  // The add flow lives outside the menu, which closes on the choice; it opens from where the dots are.
  const [adding, setAdding] = useState(false);
  const at = useRef<HTMLDivElement>(null);
  const copy = () => {
    const url = `${window.location.origin}${window.location.pathname}#${anchor}`;
    void navigator.clipboard?.writeText(url).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <div ref={at} className="section-actions flex flex-none items-center print:hidden">
      <Menu trigger={<Icon name="more" />} label={admin ? "Section" : "Section actions"}>
        {canEdit && <MenuItem icon="add" onClick={() => setAdding(true)}>Add to this section</MenuItem>}
        {/* Stays open a moment, so "Copied" can be seen. */}
        <MenuItem icon={copied ? "check" : "link"} onClick={copy} keepOpen>{copied ? "Copied" : "Copy link to section"}</MenuItem>
        {items}
      </Menu>
      {canEdit && <AddPopover collection={collection} collections={collections} section={section} anchor={at} open={adding} onOpenChange={setAdding} />}
    </div>
  );
}

/** A section's header as a title (its first line, without a leading #) and a description (the rest), the shape headers are written in (plans/30). */
function splitHeader(header: string | null): { title: string; description: string } {
  const [first = "", ...rest] = (header ?? "").trim().split("\n");
  return { title: first.replace(/^#+\s*/, "").trim(), description: rest.join("\n").trim() };
}

const joinHeader = (title: string, description: string) => [title.trim(), description.trim()].filter(Boolean).join("\n\n") || null;

/**
 * A section's title as an h2, with its description under it. While the title
 * is being edited, "Add a description" sits below it, out of the flow, so the
 * things under the section don't move.
 */
function SectionHeading({ header, canEdit, room, onSave }: { header: string | null; canEdit: boolean; /** Whether things follow, which keep their distance from the title. */ room: boolean; onSave: (header: string | null) => void }) {
  const { title, description } = splitHeader(header);
  const [describing, setDescribing] = useState(false);
  const addDescription = canEdit && !description ? (
    // The press leaves the title's field open so the click lands; the click then saves the title and opens the description.
    <button type="button" className="label-small muted section-add-description" onMouseDown={(e) => e.preventDefault()} onClick={() => { (document.activeElement as HTMLElement | null)?.blur(); setDescribing(true); }}>Add a description</button>
  ) : undefined;
  return (
    <>
      <InlineEdit as="h2" className="section-title measure" value={title} placeholder="Add a title" canEdit={canEdit} label="Section title" maxLength={200} aside={addDescription} onSave={(next) => onSave(joinHeader(next, description))} />
      {(description || describing) && (
        <InlineEdit as="div" className="section-header section-description measure" value={description} placeholder="Add a description" canEdit={canEdit} multiline label="Section description" maxLength={20000} autoEdit={describing} onClose={() => setDescribing(false)} render={(md) => <Markdown text={md} />} onSave={(next) => onSave(joinHeader(title, next))} />
      )}
      {/* Under a title with no description, room for one line of it: "Add a description" hangs here while the title is edited, and the new description's field takes its place, so nothing below moves. */}
      {room && !description && !describing && <div className="section-gap" aria-hidden />}
    </>
  );
}

function moveIn<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [m] = next.splice(from, 1);
  next.splice(to, 0, m!);
  return next;
}

/** The stack view (plans/30): each thing drawn by its own renderer at its own height, inline, as a page to read; a row for what has none. */
function StackList({ items, itemPath, showType, frame, menuFor, react, shareUrlOf }: { items: Item[]; itemPath: (i: Item) => string; showType: boolean; frame: boolean; menuFor: (item: Item) => () => MenuEntry[]; react: { collectionId: string; canReact: boolean }; shareUrlOf: (item: Item) => string | null }) {
  return (
    <ol className="stack mt-4 flex flex-col gap-6">
      {items.map((item) => <StackItem key={item.id} item={item} itemPath={itemPath} showType={showType} frame={frame} menu={menuFor(item)} react={react} shareUrl={shareUrlOf(item)} />)}
    </ol>
  );
}

/**
 * One thing in the stack. A renderer doesn't take a right click yet, so the
 * thing's own menu, the same as in a list or grid, opens over it.
 */
function StackItem({ item, itemPath, showType, frame, menu, react, shareUrl }: { item: Item; itemPath: (i: Item) => string; showType: boolean; frame: boolean; menu: () => MenuEntry[]; react: { collectionId: string; canReact: boolean }; shareUrl: string | null }) {
  const menuProps = useContextMenu(menu);
  return (
    <li className="stack-item" {...menuProps}>
      {canRender(item.entity, "one") ? (
        <>
          {/* The bytes come with the item when the API has them; the renderer fetches them otherwise. */}
          <Renderer entity={item.entity} body={item.entity.body ?? undefined} mode="one" height={160} className={frame ? "stack-render" : "stack-render bare"} maker={item.made_by ?? null} share={shareUrl ? { url: shareUrl, title: item.entity.title ?? typeMeta(item.entity).label } : null} hearts={item.parts ? { collectionId: react.collectionId, itemId: item.id, parts: item.parts, canReact: react.canReact } : undefined} />
          {!entryFor(item.entity).titled && <Link to={itemPath(item)} className="stack-caption body-medium muted" viewTransition>{item.entity.title ?? typeMeta(item.entity).label}</Link>}
        </>
      ) : (
        <ol><ItemListRow item={item} to={itemPath(item)} showType={showType} /></ol>
      )}
    </li>
  );
}

/** Removing a section that holds things asks where they go (plans/30). */
function RemoveSectionDialog({ section, sections, count, onClose, onChoose }: { section: Section; sections: Section[]; count: number; onClose: () => void; onChoose: (things: "move" | "remove", to: string | null) => void }) {
  const others = sections.filter((s) => s.id !== section.id);
  const [to, setTo] = useState<string>(others[0]?.id ?? "");
  const label = (s: Section, i: number) => splitHeader(s.header ?? null).title.slice(0, 60) || (i === 0 ? "the first section" : `Section ${i + 1}`);
  const n = count > 0 ? plural(count, "thing") : "its things";
  return (
    <Dialog title="Remove this section?" onClose={onClose} actions={
      <>
        <button type="button" className="btn btn-text" onClick={onClose}>Cancel</button>
        <button type="button" className="btn btn-outlined" onClick={() => onChoose("remove", null)}>Remove them too</button>
        <button type="button" className="btn btn-filled" onClick={() => onChoose("move", to || null)}>Move them</button>
      </>
    }>
      <p className="body-large">Move {n} to another section, or remove them from the collection with it. The things themselves stay in your other collections.</p>
      <label className="field-label mt-4 block">Move to
        <select className="field mt-1" value={to} onChange={(e) => setTo(e.target.value)}>
          {others.map((s, i) => <option key={s.id || "default"} value={s.id}>{label(s, sections.indexOf(s) === 0 ? 0 : i + 1)}</option>)}
        </select>
      </label>
    </Dialog>
  );
}

/** Reorder mode: drag rows, or use the arrows; each drop writes one fractional position. With sections (plans/30), rows group under their headers and a row dropped under another header moves to that section. */
function ReorderList({ items, collectionId, sections }: { items: Item[]; collectionId: string; sections: Section[] | null }) {
  const act = useAction(collectionWrite, { extra: { collection_id: collectionId }, scope: "items" });
  const secs = sections ?? [{ id: "" } as Section];
  const [order, setOrder] = useState<{ item: Item; section: string }[]>(() => items.map((item) => ({ item, section: sections ? sectionOf(item, sections) : "" })));
  const [dragging, setDragging] = useState<string | null>(null);
  const commit = (list: typeof order, movedId: string) => {
    const idx = list.findIndex((r) => r.item.id === movedId);
    const row = list[idx]!;
    const prev = list.slice(0, idx).reverse().find((r) => r.section === row.section);
    const after = prev ? prev.item.id : "";
    const section = sections ? (row.section === secs[0]!.id ? "" : row.section) : undefined;
    void act.submit({ intent: "reorder", item_id: movedId, after, ...(section !== undefined ? { section } : {}) });
  };
  const place = (id: string, index: number, section: string) => {
    const from = order.findIndex((r) => r.item.id === id);
    const list = [...order];
    const [m] = list.splice(from, 1);
    list.splice(index, 0, { ...m!, section });
    return list;
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    const list = place(order[from]!.item.id, to, order[to]!.section);
    setOrder(list);
    commit(list, order[from]!.item.id);
  };
  const row = (r: { item: Item; section: string }, n: number) => {
    const i = order.indexOf(r);
    return (
      <li
        key={r.item.id}
        draggable
        onDragStart={(e) => { setDragging(r.item.id); e.dataTransfer.effectAllowed = "move"; }}
        onDragOver={(e) => { e.preventDefault(); if (dragging && dragging !== r.item.id) setOrder(place(dragging, i, r.section)); }}
        onDrop={(e) => { e.preventDefault(); if (dragging) commit(order, dragging); setDragging(null); }}
        onDragEnd={() => setDragging(null)}
        className={`row-item cursor-grab ${dragging === r.item.id ? "opacity-50" : ""}`}
      >
        <Icon name="drag" className="muted" />
        <span className="label-large tabular muted w-6 text-right">{n}</span>
        <span className="min-w-0 grow title-medium truncate">{r.item.entity.title ?? typeMeta(r.item.entity).label}</span>
        <button type="button" className="btn btn-icon" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}><Icon name="prev" className="rotate-90" /></button>
        <button type="button" className="btn btn-icon" aria-label="Move down" disabled={i === order.length - 1} onClick={() => move(i, i + 1)}><Icon name="next" className="rotate-90" /></button>
      </li>
    );
  };
  if (!sections) return <ol className="flex flex-col">{order.map((r, i) => row(r, i + 1))}</ol>;
  return (
    <div className="flex flex-col gap-6">
      {secs.map((sec, idx) => {
        const rows = order.filter((r) => r.section === sec.id);
        // Dropping on the header, or into an empty section, lands the row at that section's end.
        const end = rows.length ? order.indexOf(rows[rows.length - 1]!) + 1 : order.findIndex((r) => secs.findIndex((s) => s.id === r.section) > idx);
        return (
          <div key={sec.id || "default"}>
            <h2 className="title-medium muted px-4" onDragOver={(e) => { e.preventDefault(); if (dragging && !rows.some((r) => r.item.id === dragging)) setOrder(place(dragging, end < 0 ? order.length : end, sec.id)); }} onDrop={(e) => { e.preventDefault(); if (dragging) commit(order, dragging); setDragging(null); }}>
              {splitHeader(sec.header ?? null).title || (idx === 0 ? "First section" : `Section ${idx + 1}`)}
            </h2>
            <ol className="flex min-h-12 flex-col">{rows.map((r, i) => row(r, i + 1))}</ol>
          </div>
        );
      })}
    </div>
  );
}

/** Who changed what (plans/17), fetched when it first shows. */
function useActivity(collectionId: string, token: string | null) {
  const [entries, setEntries] = useState<Activity[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    fetch(`/api/collections/${collectionId}/activity?limit=10${token ? `&token=${encodeURIComponent(token)}` : ""}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? (r.json() as Promise<{ items: Activity[] }>) : Promise.reject(new Error(String(r.status)))))
      .then((j) => setEntries(j.items))
      .catch(() => setFailed(true));
  };
  return { entries, failed, load };
}

function ActivityEntries({ entries, failed, className }: { entries: Activity[] | null; failed: boolean; className: string }) {
  return (
    <ul className={className} aria-busy={!entries && !failed}>
      {failed && <li>Could not load the changes.</li>}
      {!entries && !failed && <li>Loading…</li>}
      {entries?.length === 0 && <li>No changes yet.</li>}
      {entries?.map((a) => (
        <li key={a.seq} className="activity-entry">
          {a.actor ? <Link to={`/@${a.actor.handle}`} className="text-on-surface">@{a.actor.handle}</Link> : "someone"}{a.via ? ` via ${a.via}` : ""} {a.verb.replace("_", " ")}
          {a.target?.title ? ` ${a.target.title}` : ""} · {timeAgo(a.at)}
        </li>
      ))}
    </ul>
  );
}

/** The changes, opened from the caption's "Updated …". */
function ActivityPopover({ collectionId, token, label }: { collectionId: string; token: string | null; label: string }) {
  const { entries, failed, load } = useActivity(collectionId, token);
  return (
    <Popover trigger={label} label="Changes" triggerClassName="caption-button" onOpen={load}>
      <ActivityEntries entries={entries} failed={failed} className="popover-list flex flex-col gap-1 body-medium muted" />
    </Popover>
  );
}

/** The same changes on their own, for the dialog a phone opens from the More menu. */
function ActivityList({ collectionId, token }: { collectionId: string; token: string | null }) {
  const { entries, failed, load } = useActivity(collectionId, token);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, [collectionId, token]);
  return <ActivityEntries entries={entries} failed={failed} className="flex flex-col gap-2 body-medium muted" />;
}

/** The tags the collection's items carry, as filters (plans/20). One list for both places it shows: behind an icon beside
    the view settings from 640 up, and as a submenu of the More menu on a phone. "All tags" clears the choice. */
function useTagFilter() {
  const { search } = useHere();
  const go = useGo();
  return (t: string) => {
    const next = new URLSearchParams(search);
    if (t) next.set("tag", t);
    else next.delete("tag");
    const q = next.toString();
    void go(q ? `?${q}` : "?", { preventScrollReset: true });
  };
}

function TagOptions({ tags, current }: { tags: { tag: string; count: number }[]; current: string | null }) {
  const choose = useTagFilter();
  return (
    <MenuRadio
      value={current ?? ""}
      onChange={choose}
      options={[{ value: "", label: "All tags" }, ...tags.map(({ tag, count }) => ({ value: tag, label: `#${tag}`, hint: count }))]}
    />
  );
}

/** The chosen tag under 640, where its picker is in the More menu: one line, cut short when long, and a tap clears it. */
function TagClear({ tag }: { tag: string }) {
  const choose = useTagFilter();
  return (
    <div className="mt-4 flex min-w-0 unfold-640">
      <button type="button" className="tag-clear type-filter" aria-current="true" aria-label={`Clear tag ${tag}`} onClick={() => choose("")}>
        <span className="tag-clear-label">#{tag}</span><Icon name="close" className="!h-4 !w-4" />
      </button>
    </div>
  );
}

/** The tag filter's button: the chosen tag names it, cut short when long. */
function TagMenu({ tags, current }: { tags: { tag: string; count: number }[]; current: string | null }) {
  return (
    <Menu
      trigger={<><Icon name="tag" />{current && <span className="tag-trigger-label">#{current}</span>}<Icon name="down" className="!h-4 !w-4" /></>}
      label={current ? `Tag: ${current}` : "Filter by tag"}
      triggerClassName="btn btn-icon view-trigger"
    >
      <TagOptions tags={tags} current={current} />
    </Menu>
  );
}
