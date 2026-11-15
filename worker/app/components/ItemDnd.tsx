import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { combine } from "@atlaskit/pragmatic-drag-and-drop/combine";
import { draggable, dropTargetForElements, monitorForElements } from "@atlaskit/pragmatic-drag-and-drop/element/adapter";
import { setCustomNativeDragPreview } from "@atlaskit/pragmatic-drag-and-drop/element/set-custom-native-drag-preview";
import { pointerOutsideOfPreview } from "@atlaskit/pragmatic-drag-and-drop/element/pointer-outside-of-preview";
import { dropTargetForExternal, monitorForExternal } from "@atlaskit/pragmatic-drag-and-drop/external/adapter";
import { attachClosestEdge, extractClosestEdge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/closest-edge";
import type { Edge } from "@atlaskit/pragmatic-drag-and-drop-hitbox/types";
import { autoScrollWindowForElements } from "@atlaskit/pragmatic-drag-and-drop-auto-scroll/element";
import { autoScrollWindowForExternal } from "@atlaskit/pragmatic-drag-and-drop-auto-scroll/external";
import type { DropTargetRecord, ExternalDragType, Input } from "@atlaskit/pragmatic-drag-and-drop/types";
import { dropMessage, effectFor, incoming, isApple, isDragged, outgoing, MENAGERIE_TYPE, type Dragged, type Effect, type Incoming } from "../lib/drop";
import { addLinks, intoNew, transfer } from "../lib/dropActions";
import { afterWrite } from "../lib/queries";
import { useGo } from "../lib/nav";
import type { CollectionSummary, Item } from "../lib/types";
import { AddPopover } from "./AddPopover";
import { useSnackbar } from "./Snackbar";

// Drag and drop (plans/52) on Pragmatic drag and drop, the browser's own
// drag events: items drag in place, between sections, onto the rail's
// collections, and out to other apps; things from other apps and tabs drop
// in. The model (what a drop does, where it lands, what's written) lives in
// lib/drop.ts; this file wires it to elements.

const apple = () => typeof navigator !== "undefined" && isApple(navigator.platform || navigator.userAgent);

/** A drop target's data, by kind. */
export type TargetData =
  | { kind: "item"; collectionId: string; itemId: string; section: string | null; canEdit: boolean }
  | { kind: "section"; collectionId: string; section: string | null | undefined; canEdit: boolean; element?: HTMLElement }
  | { kind: "collection"; collectionId: string | null; canEdit: boolean; title: string; path: string; saved?: boolean }
  | { kind: "new" }
  /** A row that takes nothing itself but, held over, opens a page where the drag carries on: the rail's "All N" (plans/52). */
  | { kind: "open"; path: string };

const dataOf = (t: DropTargetRecord | undefined) => t?.data as (TargetData & Record<string | symbol, unknown>) | undefined;

/** What the person sees the drop do, as the browser's cursor takes it. */
function effectAt(source: Record<string | symbol, unknown>, target: { collectionId: string; canEdit: boolean }, input: Input): Effect | null {
  if (!isDragged(source)) return null;
  return effectFor(source, target, input, apple());
}

interface AddRequest {
  anchor: HTMLElement;
  collection: Pick<CollectionSummary, "id" | "title" | "kind"> & Partial<CollectionSummary>;
  section: string | null;
  initial?: string;
  files?: File[];
  resolve?: boolean;
}

interface Dnd {
  /** The Add flow opened at a drop, for what has to be resolved or chosen: files, text, an ambiguous link. */
  openAdd: (req: AddRequest) => void;
  /** Says what a drop did, with Undo. */
  announce: (message: string, undo?: () => Promise<void>) => void;
  /** Says something with another action, such as Choose… */
  offer: (message: string, action: { label: string; run: () => void }) => void;
  /** Saved's id, looked up on the first drag that might need it. */
  savedId: () => Promise<string | null>;
  refresh: () => void;
}

const Ctx = createContext<Dnd | null>(null);
export const useDnd = () => useContext(Ctx);

/** Everything that drops anywhere but a collection page's own list: the rail's collections, Saved, and its plus. Also scrolls the window near its edges during any drag. */
export function DndProvider({ children }: { children: ReactNode }) {
  const snackbar = useSnackbar();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState<(AddRequest & { key: number }) | null>(null);
  const saved = useRef<Promise<string | null> | null>(null);
  const dnd = useMemo<Dnd>(() => {
    const refresh = () => void afterWrite(queryClient, router, "all");
    return {
      openAdd: (req) => setAdding({ ...req, key: Date.now() }),
      announce: (message, undo) =>
        snackbar.show(message, undo ? { label: "Undo", onClick: () => void undo().then(refresh, (e: Error) => snackbar.show(`Could not undo: ${e.message}`)) } : undefined),
      offer: (message, action) => snackbar.show(message, { label: action.label, onClick: action.run }),
      savedId: () => {
        saved.current ??= fetch("/api/me/saved?limit=0", { credentials: "same-origin" }).then((r) => (r.ok ? (r.json() as Promise<{ id?: string }>) : null)).then((s) => s?.id ?? null, () => null);
        return saved.current;
      },
      refresh,
    };
  }, [snackbar, router, queryClient]);

  useEffect(() => {
    const onRail = async (target: TargetData, run: (to: { id: string; title: string; path: string }) => Promise<void>) => {
      if (target.kind === "collection") {
        const id = target.collectionId ?? (await dnd.savedId());
        if (id) await run({ id, title: target.title, path: target.path });
      }
    };
    // While anything is dragged, the page can show room to drop where there's none (an empty section).
    const dragging = (on: boolean) => document.documentElement.classList.toggle("is-dragging", on);
    return combine(
      autoScrollWindowForElements(),
      autoScrollWindowForExternal(),
      monitorForElements({ onDragStart: () => dragging(true), onDrop: () => dragging(false) }),
      monitorForExternal({ onDragStart: () => dragging(true), onDrop: () => dragging(false) }),
      monitorForElements({
        canMonitor: ({ source }) => isDragged(source.data),
        onDrop: ({ source, location }) => {
          const target = dataOf(location.current.dropTargets[0]);
          const dragged = source.data as unknown as Dragged;
          if (!target || (target.kind !== "collection" && target.kind !== "new")) return;
          const input = location.current.input;
          const names = dragged.titles ?? [];
          void (async () => {
            try {
              if (target.kind === "new") {
                const effect: Effect = dragged.canEdit && (dragged.saved || (apple() ? input.metaKey : input.shiftKey)) ? "move" : "copy";
                const made = await intoNew(effect, dragged.collectionId, dragged.itemIds, names[0] ?? "New collection");
                dnd.refresh();
                dnd.announce(dropMessage(effect, names, "a new collection"), made.undo);
                return;
              }
              await onRail(target, async (to) => {
                const effect = effectFor(dragged, { collectionId: to.id, canEdit: target.canEdit }, input, apple());
                if (!effect || to.id === dragged.collectionId) return;
                const done = await transfer(effect, dragged.collectionId, dragged.itemIds, to.id, {}, dragged.spots);
                dnd.refresh();
                dnd.announce(dropMessage(effect, names, to.title), done.undo);
              });
            } catch (e) {
              dnd.announce(`Could not drop it: ${(e as Error).message}`);
            }
          })();
        },
      }),
      monitorForExternal({
        onDrop: ({ source, location }) => {
          const target = dataOf(location.current.dropTargets[0]);
          if (!target || target.kind !== "collection") return;
          const what = readExternal(source);
          if (!what) return;
          void onRail(target, async (to) => {
            const element = location.current.dropTargets[0]!.element as HTMLElement;
            await takeIn(dnd, what, { id: to.id, title: to.title, kind: "list" }, null, element, location.current.input);
          }).catch((e: Error) => dnd.announce(`Could not drop it: ${e.message}`));
        },
      }),
    );
  }, [dnd]);

  return (
    <Ctx.Provider value={dnd}>
      {children}
      {adding && <DropAdd key={adding.key} req={adding} onClose={() => setAdding(null)} />}
    </Ctx.Provider>
  );
}

function DropAdd({ req, onClose }: { req: AddRequest; onClose: () => void }) {
  const anchor = useRef<HTMLElement | null>(req.anchor);
  return <AddPopover collection={req.collection as CollectionSummary} section={req.section} anchor={anchor} open initial={req.initial} initialFiles={req.files} resolveInitial={req.resolve ?? true} onOpenChange={(open) => !open && onClose()} />;
}

/** What an outside drag carries, read at the drop. */
export function readExternal(source: ExternalDragType["payload"]): Incoming | null {
  const files = source.items.filter((i) => i.kind === "file").map((i) => i.getAsFile()).filter((f): f is File => Boolean(f));
  return incoming((type) => source.getStringData(type), files, window.location.origin);
}

/**
 * Takes in what came from outside (plans/52, "Into the browser"): another
 * tab's items exactly, files and text through the Add flow, links saved at
 * once with a choice offered for the ones that need one.
 */
export async function takeIn(dnd: Dnd, what: Incoming, to: AddRequest["collection"], section: string | null, anchor: HTMLElement, input: Input, where = to.kind === "saved" ? "Saved" : to.title) {
  if (what.kind === "menagerie") {
    const d = what.dragged;
    if (d.collectionId === to.id) return;
    const effect = effectFor(d, { collectionId: to.id, canEdit: true }, input, apple()) ?? "copy";
    const done = await transfer(effect, d.collectionId, d.itemIds, to.id, { section }, d.spots);
    dnd.refresh();
    dnd.announce(dropMessage(effect, d.titles ?? d.itemIds.map(() => ""), where), done.undo);
    return;
  }
  if (what.kind === "urls") {
    const { added, choose } = await addLinks(to.id, what.urls, section);
    dnd.refresh();
    if (choose.length) dnd.offer(`${added ? `Saved ${added} to ${where}. ` : ""}${choose.length === 1 ? "That link" : `${choose.length} links`} could be more than one thing`, { label: "Choose…", run: () => dnd.openAdd({ anchor, collection: to, section, initial: choose[0] }) });
    else dnd.announce(`Saved ${added === 1 ? "it" : `${added} things`} to ${where}`);
    return;
  }
  if (what.kind === "files") return dnd.openAdd({ anchor, collection: to, section, files: what.files });
  dnd.openAdd({ anchor, collection: to, section, initial: what.text, resolve: false });
}

/** What dragging an item needs to know about where it is. */
export interface ItemDndContext {
  collection: Pick<CollectionSummary, "id" | "kind" | "title">;
  canEdit: boolean;
  /** Drops beside items reorder only in hand order. */
  reorder: boolean;
  /** The items a drag of this one carries: the selection when it's part of one. */
  carried: (item: Item) => Item[];
  pathFor: (item: Item) => string;
  /** The item's section as the API names it (null for the default). */
  sectionOf: (item: Item) => string | null;
  /** Where the carried items sit, for a move's Undo. */
  spotsOf: (items: Item[]) => NonNullable<Dragged["spots"]>;
  axis: "vertical" | "horizontal";
}

/** An item as a drag source and a place to drop beside. Returns the ref for its outer element, which edge a drop would land on, and whether it's being dragged. */
export function useItemDnd<T extends HTMLElement>(item: Item, ctx: ItemDndContext | null): { ref: (el: T | null) => void; edge: Edge | null; dragging: boolean } {
  const [element, ref] = useState<T | null>(null);
  const [edge, setEdge] = useState<Edge | null>(null);
  const [dragging, setDragging] = useState(false);
  // The latest context, read when a drag starts rather than tearing the targets down on every render.
  const latest = useRef(ctx);
  useEffect(() => {
    latest.current = ctx;
  });
  const enabled = Boolean(ctx);
  const axis = ctx?.axis ?? "vertical";
  useEffect(() => {
    if (!element || !enabled) return;
    const edges: Edge[] = axis === "vertical" ? ["top", "bottom"] : ["left", "right"];
    const here = () => latest.current!;
    const targetData = (input: Input) =>
      attachClosestEdge({ kind: "item", collectionId: here().collection.id, itemId: item.id, section: here().sectionOf(item), canEdit: here().canEdit } satisfies TargetData, { element, input, allowedEdges: edges });
    const showEdge = (self: DropTargetRecord, sourceIds: string[]) => setEdge(sourceIds.includes(item.id) ? null : extractClosestEdge(self.data));
    return combine(
      draggable({
        element,
        getInitialData: () => {
          const c = here();
          const items = c.carried(item);
          return { type: "menagerie-items", collectionId: c.collection.id, saved: c.collection.kind === "saved", canEdit: c.canEdit, itemIds: items.map((i) => i.id), entityIds: items.map((i) => i.entity.id), titles: items.map((i) => i.entity.title ?? ""), spots: c.spotsOf(items) } satisfies Dragged;
        },
        getInitialDataForExternal: () => {
          const c = here();
          const out = outgoing(c.carried(item), { origin: window.location.origin, pathFor: c.pathFor, source: { collectionId: c.collection.id, saved: c.collection.kind === "saved", canEdit: c.canEdit } });
          return { "text/uri-list": out["text/uri-list"], "text/plain": out["text/plain"], "text/html": out["text/html"], [MENAGERIE_TYPE]: out[MENAGERIE_TYPE] };
        },
        onGenerateDragPreview: ({ nativeSetDragImage, source }) => {
          const n = (source.data as unknown as Dragged).itemIds.length;
          if (n < 2) return;
          setCustomNativeDragPreview({
            nativeSetDragImage,
            getOffset: pointerOutsideOfPreview({ x: "12px", y: "8px" }),
            render: ({ container }) => {
              const chip = document.createElement("div");
              chip.className = "drag-preview";
              chip.textContent = `${n} things`;
              container.appendChild(chip);
            },
          });
        },
        onDragStart: () => setDragging(true),
        onDrop: () => setDragging(false),
      }),
      dropTargetForElements({
        element,
        canDrop: ({ source, input }) => here().reorder && effectAt(source.data, { collectionId: here().collection.id, canEdit: here().canEdit }, input) !== null,
        getData: ({ input }) => targetData(input),
        getDropEffect: ({ source, input }) => effectAt(source.data, { collectionId: here().collection.id, canEdit: here().canEdit }, input) ?? "move",
        getIsSticky: () => true,
        onDragEnter: ({ self, source }) => showEdge(self, (source.data as unknown as Dragged).itemIds),
        onDrag: ({ self, source }) => showEdge(self, (source.data as unknown as Dragged).itemIds),
        onDragLeave: () => setEdge(null),
        onDrop: () => setEdge(null),
      }),
      dropTargetForExternal({
        element,
        // Only another tab's items land beside a thing; links, files, and text land at the section's end, which lights instead.
        canDrop: ({ source }) => here().reorder && here().canEdit && source.types.includes(MENAGERIE_TYPE),
        getData: ({ input }) => targetData(input),
        getDropEffect: () => "copy",
        onDragEnter: ({ self }) => setEdge(extractClosestEdge(self.data)),
        onDrag: ({ self }) => setEdge(extractClosestEdge(self.data)),
        onDragLeave: () => setEdge(null),
        onDrop: () => setEdge(null),
      }),
    );
  }, [element, enabled, axis, item]);
  return { ref, edge, dragging };
}

/** A section, or a whole list, as a place to drop at its end: lit while something can land in it. */
export function useSectionTarget(data: Extract<TargetData, { kind: "section" }> | null): { ref: (el: HTMLElement | null) => void; over: boolean } {
  const [element, ref] = useState<HTMLElement | null>(null);
  const [over, setOver] = useState(false);
  const latest = useRef(data);
  useEffect(() => {
    latest.current = data;
  });
  const enabled = Boolean(data);
  useEffect(() => {
    if (!element || !enabled) return;
    const here = () => latest.current!;
    return combine(
      dropTargetForElements({
        element,
        canDrop: ({ source, input }) => {
          const d = here();
          const effect = effectAt(source.data, d, input);
          // Within the collection, only a change of section means anything here.
          return effect !== null && (d.section !== undefined || (source.data as unknown as Dragged).collectionId !== d.collectionId);
        },
        getData: () => ({ ...here(), element }),
        getDropEffect: ({ source, input }) => effectAt(source.data, here(), input) ?? "move",
        // Lit only when the drop lands at its end: over one of its things, that thing's line says where instead.
        onDrag: ({ location }) => setOver(location.current.dropTargets[0]?.element === element),
        onDragLeave: () => setOver(false),
        onDrop: () => setOver(false),
      }),
      dropTargetForExternal({
        element,
        canDrop: () => here().canEdit,
        getData: () => ({ ...here(), element }),
        getDropEffect: () => "copy",
        onDrag: ({ location }) => setOver(location.current.dropTargets[0]?.element === element),
        onDragLeave: () => setOver(false),
        onDrop: () => setOver(false),
      }),
    );
  }, [element, enabled]);
  return { ref, over };
}

/** A section, or a page's whole list, that takes drops at its end and lights while one can land there. */
export function DropSection({ data, as: Tag = "section", className = "", children, ...rest }: { data: Extract<TargetData, { kind: "section" }> | null; as?: "section" | "div"; className?: string; children: ReactNode; id?: string; "aria-label"?: string; "data-section"?: string }) {
  const { ref, over } = useSectionTarget(data);
  return (
    <Tag ref={ref} className={`${className} ${over ? "drop-over" : ""}`} {...rest}>
      {children}
    </Tag>
  );
}

/** What ⌘X took, until it's pasted somewhere else or Esc (plans/52, "The clipboard"). */
let cutHeld: { collectionId: string; itemIds: string[] } | null = null;
export const clipboardCut = {
  get: () => cutHeld,
  set: (next: typeof cutHeld) => {
    cutHeld = next;
  },
};

// Long enough that passing over a collection on the way to another doesn't open it.
const SPRING_MS = 800;

/** A collection in the rail (or Saved) as a drop target; held over for a moment, it opens, so the drop can land in a place in it. */
export function useRailTarget(data: Extract<TargetData, { kind: "collection" | "new" | "open" }> | null): { ref: (el: HTMLElement | null) => void; over: boolean } {
  const [element, ref] = useState<HTMLElement | null>(null);
  const [over, setOver] = useState(false);
  const navigate = useGo();
  const latest = useRef(data);
  const go = useRef(navigate);
  useEffect(() => {
    latest.current = data;
    go.current = navigate;
  });
  const enabled = Boolean(data);
  useEffect(() => {
    if (!element || !enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const enter = () => {
      setOver(true);
      const d = latest.current;
      if ((d?.kind === "collection" || d?.kind === "open") && !element.matches("[aria-current='page']")) timer = setTimeout(() => void go.current(d.path), SPRING_MS);
    };
    const leave = () => {
      setOver(false);
      clearTimeout(timer);
    };
    const canTake = (source: Record<string | symbol, unknown>, input: Input) => {
      const d = latest.current!;
      if (d.kind === "new" || d.kind === "open") return isDragged(source);
      return d.canEdit && (!isDragged(source) || d.collectionId === null || effectAt(source, { collectionId: d.collectionId, canEdit: d.canEdit }, input) !== null);
    };
    return combine(
      dropTargetForElements({
        element,
        canDrop: ({ source, input }) => canTake(source.data, input) && !(latest.current?.kind === "collection" && latest.current.collectionId === (source.data as unknown as Dragged).collectionId),
        getData: () => ({ ...latest.current! }),
        getDropEffect: ({ source, input }) => {
          const d = latest.current!;
          // Nothing lands on a row that only opens a page: the cursor shows a link to it while it waits.
          if (d.kind === "open") return "link";
          if (d.kind !== "collection" || !d.collectionId) return (source.data as unknown as Dragged).saved ? "move" : "copy";
          return effectAt(source.data, { collectionId: d.collectionId, canEdit: d.canEdit }, input) ?? "copy";
        },
        onDragEnter: enter,
        onDragLeave: leave,
        onDrop: leave,
      }),
      dropTargetForExternal({
        element,
        canDrop: () => latest.current?.kind === "open" || (latest.current?.kind === "collection" && latest.current.canEdit),
        getData: () => ({ ...latest.current! }),
        getDropEffect: () => (latest.current?.kind === "open" ? "link" : "copy"),
        onDragEnter: enter,
        onDragLeave: leave,
        onDrop: leave,
      }),
      () => clearTimeout(timer),
    );
  }, [element, enabled]);
  return { ref, over };
}

/** A collection page's own drops: beside an item or into a section, from this page, another page, or outside. */
export function useCollectionDrops(opts: {
  collection: AddRequest["collection"];
  /** What a drop into a section says it landed in. */
  sectionName: (section: string | null) => string;
  onItems: (drop: { dragged: Dragged; effect: Effect; section: string | null; overId: string | null; edge: Edge | null; sectionEl: HTMLElement | null }) => void;
}) {
  const dnd = useDnd();
  const latest = useRef(opts);
  useEffect(() => {
    latest.current = opts;
  });
  useEffect(() => {
    if (!dnd) return;
    const mine = (t: TargetData | undefined): t is Extract<TargetData, { kind: "item" | "section" }> => Boolean(t && (t.kind === "item" || t.kind === "section") && t.collectionId === latest.current.collection.id);
    const where = (targets: DropTargetRecord[]) => {
      const t = dataOf(targets[0]);
      if (!mine(t)) return null;
      const sectionTarget = targets.map(dataOf).find((x) => x?.kind === "section") as Extract<TargetData, { kind: "section" }> | undefined;
      return {
        section: t.kind === "item" ? t.section : (t.section ?? null),
        overId: t.kind === "item" ? t.itemId : null,
        edge: t.kind === "item" ? extractClosestEdge(targets[0]!.data) : null,
        sectionEl: (sectionTarget?.element as HTMLElement | undefined) ?? (targets[0]!.element as HTMLElement),
      };
    };
    return combine(
      monitorForElements({
        canMonitor: ({ source }) => isDragged(source.data),
        onDrop: ({ source, location }) => {
          const at = where(location.current.dropTargets);
          if (!at) return;
          const dragged = source.data as unknown as Dragged;
          const effect = effectFor(dragged, { collectionId: latest.current.collection.id, canEdit: true }, location.current.input, apple());
          if (effect) latest.current.onItems({ dragged, effect, ...at });
        },
      }),
      monitorForExternal({
        onDrop: ({ source, location }) => {
          const at = where(location.current.dropTargets);
          if (!at) return;
          const what = readExternal(source);
          if (!what) return;
          if (what.kind === "menagerie") {
            const effect = effectFor(what.dragged, { collectionId: latest.current.collection.id, canEdit: true }, location.current.input, apple()) ?? "copy";
            latest.current.onItems({ dragged: what.dragged, effect, ...at });
            return;
          }
          void takeIn(dnd, what, latest.current.collection, at.section, at.sectionEl ?? (location.current.dropTargets[0]!.element as HTMLElement), location.current.input, latest.current.sectionName(at.section)).catch((e: Error) => dnd.announce(`Could not drop it: ${e.message}`));
        },
      }),
    );
  }, [dnd]);
}

export type { Edge };
