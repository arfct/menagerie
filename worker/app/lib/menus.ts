import type { MenuEntry } from "../components/ContextMenu";
import { canRender } from "../components/Renderer";
import { makeFromPath, makesFrom } from "./madeFrom";
import { shareLink } from "./share";
import { markWordsFor, typeMeta, type CollectionSummary, type Item } from "./types";

// The context menus' entries (ContextMenu), one builder per kind of thing.
// Each entry talks to the API directly and revalidates, so a menu works the
// same on any page a thing appears on.

interface Ask {
  prompt(o: { title: string; label: string; value?: string; multiline?: boolean; confirm?: string }): Promise<string | null>;
  confirm(o: { title: string; body: string; confirm?: string; danger?: boolean }): Promise<boolean>;
  choose(o: { title: string; options: { value: string; label: string; hint?: string }[] }): Promise<string | null>;
}

export interface MenuDeps {
  ask: Ask;
  snack: (message: string, action?: { label: string; onClick: () => void }) => void;
  navigate: (to: string, opts?: { preventScrollReset?: boolean }) => void;
  revalidate: () => void;
  origin: string;
}

/** Sent on window when a thing is taken out of the viewer's ranking, so an open compare card reloads. */
export const RERANK_EVENT = "menagerie:rerank";

async function call(method: string, path: string, json?: unknown): Promise<{ ok: boolean; data: unknown }> {
  const res = await fetch(`/api${path}`, { method, credentials: "same-origin", headers: json === undefined ? undefined : { "content-type": "application/json" }, body: json === undefined ? undefined : JSON.stringify(json) });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { ok: res.ok, data };
}

async function copy(text: string, deps: MenuDeps) {
  try {
    await navigator.clipboard.writeText(text);
    deps.snack("Link copied");
  } catch {
    deps.snack("Could not copy the link");
  }
}

const failed = (deps: MenuDeps, what: string, res: { data: unknown }) => deps.snack(`Could not ${what}${(res.data as { message?: string } | null)?.message ? `: ${(res.data as { message: string }).message}` : ""}`);

/** Where a save can go: collections the viewer can add to, with their type as a hint. */
function targets(collections: CollectionSummary[], except: string | null) {
  return collections
    .filter((c) => c.id !== except && (c.role === "admin" || c.role === "edit"))
    .map((c) => ({ value: c.id, label: c.kind === "saved" ? "Saved" : c.title, hint: c.type && c.kind !== "saved" ? typeMeta(c.type).plural : undefined }));
}

/** An item in a collection: open, edit, note, status, move, add elsewhere, copy, remove. */
export function itemEntries(o: {
  item: Item;
  collection: Pick<CollectionSummary, "id" | "title" | "kind"> & { cover_item_id?: string | null };
  to: string;
  canEdit: boolean;
  signedIn: boolean;
  collections: CollectionSummary[];
  /** Admins choose the collection's thumbnail (plans/51) and an item's picture from its links (plans/65). */
  admin?: boolean;
  /** The viewer can rank here and has placed this thing (plans/54). */
  canRerank?: boolean;
  /** The signed-in person's id: Report is offered on items someone else added (plans/10). */
  viewerId?: string | null;
  /** The address to send someone for this item (lib/share.ts); Copy link copies it too. None in Saved. */
  shareUrl?: string | null;
}, deps: MenuDeps): MenuEntry[] {
  const { item, collection, to, canEdit, signedIn, collections } = o;
  const e = item.entity;
  const where = collection.kind === "saved" ? "Saved" : collection.title;
  // An item opens as a dialog over the list, which keeps its place.
  const out: MenuEntry[] = [{ label: "Open", icon: "open", onSelect: () => deps.navigate(to, { preventScrollReset: true }) }];
  if (canEdit && canRender(e, "edit")) out.push({ label: "Edit", icon: "edit", onSelect: () => deps.navigate(`${to}${to.includes("?") ? "&" : "?"}edit=1`, { preventScrollReset: true }) });
  // Types made from this thing (plans/58): "New <label>" opens the new type's editor, handed this thing.
  if (signedIn) for (const m of makesFrom(e)) out.push({ label: m.label, icon: "add", onSelect: () => deps.navigate(makeFromPath(m, e.id)) });
  if (canEdit)
    out.push({
      label: item.note ? "Edit note" : "Add a note",
      icon: "note",
      onSelect: async () => {
        const note = await deps.ask.prompt({ title: item.note ? "Edit note" : "Add a note", label: `Your note on ${e.title ?? typeMeta(e).label}`, value: item.note ?? "", multiline: true });
        if (note === null) return;
        const res = await call("PATCH", `/collections/${collection.id}/items/${item.id}`, { note: note.trim() || null });
        if (!res.ok) return failed(deps, "save the note", res);
        deps.revalidate();
      },
    });
  if (canEdit)
    out.push({
      label: item.tags?.length ? "Edit tags" : "Add tags",
      icon: "tag",
      onSelect: async () => {
        const typed = await deps.ask.prompt({ title: item.tags?.length ? "Edit tags" : "Add tags", label: "Tags, separated by commas", value: (item.tags ?? []).join(", ") });
        if (typed === null) return;
        const tags = typed.split(",").map((t) => t.trim()).filter(Boolean);
        const res = await call("PATCH", `/collections/${collection.id}/items/${item.id}`, { tags });
        if (!res.ok) return failed(deps, "save the tags", res);
        deps.revalidate();
      },
    });
  if (signedIn) {
    out.push("separator");
    // The type's marks (plans/25), each on or off by itself.
    const words = markWordsFor(e);
    for (const kind of ["done", "want", "own"] as const) {
      const w = words[kind];
      if (!w) continue;
      const on = Boolean(item.marks?.[kind]);
      out.push({
        label: kind === "want" && item.marks?.done ? words.want!.again : w.label,
        checked: on,
        onSelect: async () => {
          const res = await call("PUT", `/entities/${e.id}/marks`, { [kind]: !on });
          if (!res.ok) return failed(deps, "save that", res);
          deps.revalidate();
        },
      });
    }
  }
  out.push("separator");
  if (canEdit && targets(collections, collection.id).length)
    out.push({
      label: "Move to…",
      icon: "move",
      onSelect: async () => {
        const dest = await deps.ask.choose({ title: `Move ${e.title ?? "this"} to`, options: targets(collections, collection.id) });
        if (!dest) return;
        const res = await call("POST", `/collections/${collection.id}/items/move`, { item_ids: [item.id], to: dest });
        if (!res.ok) return failed(deps, "move it", res);
        deps.snack(`Moved to ${targets(collections, null).find((t) => t.value === dest)?.label ?? "the collection"}`);
        deps.revalidate();
      },
    });
  if (signedIn && targets(collections, collection.id).length)
    out.push({
      label: "Add to…",
      icon: "bookmarks",
      onSelect: async () => {
        const dest = await deps.ask.choose({ title: `Add ${e.title ?? "this"} to`, options: targets(collections, collection.id) });
        if (!dest) return;
        const res = await call("POST", `/collections/${dest}/items`, { items: [{ entity_id: e.id }] });
        if (!res.ok) return failed(deps, "add it", res);
        const added = ((res.data as { added?: unknown[] }).added ?? []).length;
        deps.snack(`${added ? "Added to" : "Already in"} ${targets(collections, null).find((t) => t.value === dest)?.label ?? "the collection"}`);
      },
    });
  if (o.admin && collection.kind !== "saved") {
    const isCover = collection.cover_item_id === item.id;
    out.push({
      label: isCover ? "Remove as thumbnail" : "Use as thumbnail",
      icon: "image",
      onSelect: async () => {
        const res = await call("PATCH", `/collections/${collection.id}/items/${item.id}`, { cover: !isCover });
        if (!res.ok) return failed(deps, isCover ? "remove the thumbnail" : "set the thumbnail", res);
        deps.revalidate();
        deps.snack(isCover ? "The thumbnail is the mosaic again" : `${e.title ?? "It"} is the thumbnail`);
      },
    });
  }
  // Which of the thing's links gives the item its picture here (plans/65); the chooser lists the links with pictures.
  if (o.admin) {
    out.push({
      label: "Choose picture…",
      icon: "image",
      onSelect: async () => {
        const res = await call("GET", `/entities/${e.id}/anchors`);
        const anchors = ((res.data as { anchors?: { url: string; site_name: string | null; domain: string; title: string | null; image_url: string | null; canonical?: boolean }[] } | null)?.anchors ?? []).filter((a) => a.image_url);
        if (!res.ok || anchors.length === 0) return deps.snack(res.ok ? "None of its links has a picture" : "Could not read its links");
        const AUTO = "automatic";
        const options = [
          { value: AUTO, label: "Automatic", hint: item.link ? "The thing's own picture" : "In use" },
          ...anchors.map((a) => ({ value: a.url, label: a.site_name || a.domain, hint: item.link === a.url ? "In use" : a.canonical === false ? "Unrecognized" : (a.title ?? undefined) })),
        ];
        const picked = await deps.ask.choose({ title: `Picture for ${e.title ?? "this"} here`, options });
        if (picked === null || picked === (item.link ?? AUTO)) return;
        const set = await call("PATCH", `/collections/${collection.id}/items/${item.id}`, { link: picked === AUTO ? null : picked });
        if (!set.ok) return failed(deps, "change the picture", set);
        deps.revalidate();
      },
    });
  }
  if (o.canRerank) {
    out.push({
      label: "Rerank",
      icon: "ranked",
      onSelect: async () => {
        const res = await call("DELETE", `/collections/${collection.id}/ranking/items/${e.id}`);
        if (!res.ok) return failed(deps, "rerank it", res);
        // The compare card reloads and asks about it again.
        window.dispatchEvent(new CustomEvent(RERANK_EVENT, { detail: { collectionId: collection.id, entityId: e.id } }));
        deps.revalidate();
      },
    });
  }
  // Share opens the system sheet (Messages among its targets) where the browser has one; elsewhere Copy link does the same work.
  if (o.shareUrl && typeof navigator !== "undefined" && typeof navigator.share === "function") {
    const url = o.shareUrl;
    out.push({ label: "Share", icon: "share", onSelect: () => void shareLink(url, e.title ?? typeMeta(e).label).then((r) => r === "copied" && deps.snack("Link copied")) });
  }
  out.push({ label: "Copy link", icon: "link", onSelect: () => void copy(o.shareUrl ?? `${deps.origin}${to.split("?")[0]}`, deps) });
  if (signedIn && o.viewerId && item.added_by.id !== o.viewerId)
    out.push({
      label: "Report",
      icon: "policy",
      onSelect: async () => {
        const reason = await deps.ask.prompt({ title: `Report ${e.title ?? "this item"}`, label: "What is wrong with it? A person reads every report.", multiline: true, confirm: "Report" });
        if (!reason?.trim()) return;
        const res = await call("POST", "/reports", { target_kind: "item", target_id: item.id, reason: reason.trim().slice(0, 2000) });
        if (!res.ok) return failed(deps, "send the report", res);
        deps.snack("Reported. Thank you.");
      },
    });
  if (canEdit) {
    out.push("separator");
    out.push({
      label: `Remove from ${where}`,
      icon: "delete",
      danger: true,
      onSelect: async () => {
        const res = await call("DELETE", `/collections/${collection.id}/items/${item.id}`);
        if (!res.ok) return failed(deps, "remove it", res);
        deps.revalidate();
        deps.snack(`Removed from ${where}`, {
          label: "Undo",
          onClick: async () => {
            // From Recently deleted, with its place, note, comments, and hearts (plans/62).
            await call("POST", `/me/deleted/${item.id}/restore`, {});
            deps.revalidate();
          },
        });
      },
    });
  }
  return out;
}

/** A collection, wherever it appears: open, rename, edit, share, duplicate, copy, delete. */
export function collectionEntries(o: { c: Pick<CollectionSummary, "id" | "title" | "kind">; path: string; admin: boolean; signedIn: boolean; here: string }, deps: MenuDeps): MenuEntry[] {
  const { c, path, admin, signedIn, here } = o;
  const saved = c.kind === "saved";
  const out: MenuEntry[] = [{ label: "Open", icon: "open", onSelect: () => deps.navigate(path) }];
  if (admin && !saved) {
    out.push({
      label: "Rename",
      icon: "edit",
      onSelect: async () => {
        const title = await deps.ask.prompt({ title: "Rename collection", label: "Name", value: c.title, confirm: "Rename" });
        if (!title?.trim() || title.trim() === c.title) return;
        const res = await call("PATCH", `/collections/${c.id}`, { title: title.trim() });
        if (!res.ok) return failed(deps, "rename it", res);
        deps.revalidate();
      },
    });
    out.push({ label: "Edit details", icon: "tune", onSelect: () => deps.navigate(`${path}?edit=1`) });
    out.push({ label: "Share", icon: "share", onSelect: () => deps.navigate(`${path}/share`) });
  }
  if (signedIn && !saved)
    out.push({
      label: "Duplicate",
      icon: "copy",
      onSelect: async () => {
        const res = await call("POST", `/collections/${c.id}/duplicate`, {});
        if (!res.ok) return failed(deps, "duplicate it", res);
        const copyOf = res.data as CollectionSummary;
        deps.revalidate();
        deps.snack(`Made ${copyOf.title}`, { label: "Open", onClick: () => deps.navigate(`/@${copyOf.owner.handle}/${copyOf.slug}`) });
      },
    });
  out.push({ label: "Copy link", icon: "link", onSelect: () => void copy(`${deps.origin}${path}`, deps) });
  if (admin && !saved) {
    out.push("separator");
    out.push({
      label: "Delete",
      icon: "delete",
      danger: true,
      // It goes to Recently deleted, so it needs no prompt (plans/62, decision 4).
      onSelect: async () => {
        const res = await call("DELETE", `/collections/${c.id}`);
        if (!res.ok) return failed(deps, "delete it", res);
        if (here.startsWith(path)) deps.navigate("/collections");
        deps.revalidate();
        deps.snack(`Moved ${c.title} to Recently deleted`, {
          label: "Undo",
          onClick: async () => {
            await call("POST", `/me/deleted/${c.id}/restore`, {});
            deps.revalidate();
          },
        });
      },
    });
  }
  return out;
}
