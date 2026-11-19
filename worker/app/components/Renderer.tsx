import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "@tanstack/react-router";
import registry from "@menagerie/renderers/renderers.json";
import { lookup, scriptFor, trustFor, type Entry, type Mode } from "@menagerie/renderers/registry";
import type { Draft, Handle, LookupAnswer, MadeFrom, Mount, RenderItem, RenderPage, RenderParams, RenderPreview, RenderRecord, RendererMessage } from "@menagerie/renderers/index";
import { answerFrom, answerLookup } from "../lib/madeFrom";

// The modules run only in the browser; the server bundle leaves them out.
const RENDERERS: Record<string, () => Promise<{ default: Mount }>> = import.meta.env.SSR ? {} : (await import("@menagerie/renderers/index")).RENDERERS;
import { useRoot } from "../lib/session";
import type { Entity } from "../lib/types";
import { resolvedTheme } from "../lib/theme";
import { HeartPicker, sendHeart, withMine, NO_REACTIONS, type Reactions } from "./Heart";

// Draws a thing, or many, with its type's renderer (plans/13). A
// page-trusted renderer mounts straight into a div here, as a lazy chunk;
// a frame-trusted one runs on the render origin in a sandboxed iframe
// without allow-same-origin, fed by postMessage after the bytes are fetched
// through the API (where roleFor runs), so user bytes that run never appear
// in this document (plans/02, Renderers). Either way the renderer gets the
// same params and talks back through the same messages.

export type RendererProps = {
  /** The thing, or for `many`, any object naming the items' type; its preview and page fields, when present, reach the renderer. */
  entity: Pick<Entity, "id" | "media_type" | "subtype" | "title"> & Partial<Pick<Entity, "preview_url" | "preview_hash" | "preview_width" | "preview_height" | "page">>;
  /** The bytes as text, when the caller has them; otherwise fetched. */
  body?: string | null;
  items?: RenderItem[];
  mode?: Mode;
  height?: number | string;
  className?: string;
  /** Preview mode: ask for a PNG too. */
  image?: boolean;
  readonly?: boolean;
  onMessage?: (message: RendererMessage) => void;
  /** Many mode: the item the reader is pointing at, for the view to bring forward (Handle.focus). Page renderers only. */
  focus?: string | null;
  /** Edit mode, making a type from a thing (plans/58): the thing and its credits, as `params.from`. */
  from?: MadeFrom;
  /** One mode, a thing shown as an item (plans/61): its parts' reactions, and whether the viewer may react. The host answers the renderer's hearts. */
  hearts?: { collectionId: string; itemId: string; parts: Record<string, Reactions>; canReact: boolean };
  /** One mode: who made a personal thing (a Recast), as `params.maker`. */
  maker?: { display_name?: string | null; handle: string } | null;
  /** One mode: the item's address to send someone, for a renderer that draws its own Share control (lib/share.ts). */
  share?: { url: string; title: string } | null;
};

export function entryFor(e: Pick<Entity, "media_type" | "subtype">): Entry {
  return lookup(registry, e.media_type, e.subtype);
}

/** True when the type's renderer can run here and answers this mode. */
export function canRender(e: Pick<Entity, "media_type" | "subtype">, mode: Mode): boolean {
  const entry = entryFor(e);
  // Decided from the registry alone, so the server and the browser agree on what gets a renderer; the module loads on mount.
  return trustFor(entry, mode) === "page" && entry.modes.includes(mode);
}

/** True when the thing draws as a map (places, routes, tracks): its detail goes in columns beside the map on wide screens. */
export function drawsMap(e: Pick<Entity, "media_type" | "subtype">): boolean {
  return scriptFor(entryFor(e), "one") === "/r/map.js";
}

/** True when a thing's editor runs in the page while its drawing runs in the frame (plans/42, sites): the product then shows the drawing under the editor, fed the draft. */
export function drawsDraftInFrame(e: Pick<Entity, "media_type" | "subtype">): boolean {
  const entry = entryFor(e);
  return entry.modes.includes("edit") && trustFor(entry, "edit") === "page" && trustFor(entry, "one") === "frame";
}

/**
 * Whether a media type's bytes are text (plans/42). Binary families (fonts,
 * images other than SVG, audio, video, and the archive and document formats)
 * reach a renderer as `bytes`; everything else as `body`, as every type did
 * before binary bodies, so a text type with an `application/` name (TOML,
 * YAML, INI, shell) still arrives as text.
 */
export function isTextType(mediaType: string): boolean {
  const mt = mediaType.toLowerCase().split(";")[0]!.trim();
  if (mt.endsWith("+json") || mt.endsWith("+xml")) return true;
  return !/^(font|audio|video)\//.test(mt) && !(mt.startsWith("image/") && mt !== "image/svg+xml") && !/^application\/(octet-stream|pdf|zip|gzip|x-tar|x-7z-compressed|vnd\.garmin\.fit|font-)/.test(mt);
}

export function Renderer(props: RendererProps) {
  const entry = entryFor(props.entity);
  const forced = useForcedFrame();
  return trustFor(entry, props.mode ?? "one") === "frame" || (forced && !props.image && props.mode !== "edit") ? <FrameRenderer {...props} entry={entry} /> : <PageRenderer {...props} entry={entry} />;
}

/**
 * The live drawing under an editor (plans/42, sites): for a type whose
 * `edit` runs in the page and whose `one` runs in the frame, a second
 * renderer in `one` mode fed the draft's body, a third of a second after
 * the last keystroke. Nothing for every other type. The editor's draft is
 * content, so it never touches this document: the frame draws it.
 */
export function DraftDrawing({ entity, draft, height = "auto" }: { entity: RendererProps["entity"]; draft: Draft | null; height?: number | "auto" }) {
  const live = drawsDraftInFrame(entity);
  const [settled, setSettled] = useState<Draft | null>(draft);
  useEffect(() => {
    if (!live) return;
    const t = setTimeout(() => setSettled(draft), 300);
    return () => clearTimeout(t);
  }, [live, draft]);
  if (!live || !settled) return null;
  return <Renderer entity={{ ...entity, title: settled.title ?? entity.title }} body={settled.body} mode="one" height={height} className="draft-drawing" />;
}

/**
 * Development: `?trust=frame` on the page (sticky for the tab) runs every
 * page-trusted renderer in the render origin's frame instead, which is how
 * a module is checked in both hosts without editing the registry (plans/27).
 * The server snapshot is false so its markup and the first client render
 * agree; `canRender` keeps answering from the registry. Preview images and
 * the editor stay in the page: the frame answers neither.
 */
const noSubscribe = () => () => {};
function forcedFrame(): boolean {
  if (!import.meta.env.DEV) return false;
  const key = "menagerie.trust";
  const q = new URLSearchParams(window.location.search).get("trust");
  if (q === "frame") sessionStorage.setItem(key, "frame");
  else if (q === "page") sessionStorage.removeItem(key);
  return sessionStorage.getItem(key) === "frame";
}
function useForcedFrame(): boolean {
  return useSyncExternalStore(noSubscribe, forcedFrame, () => false);
}

const needsBody = (mode: Mode) => mode !== "many";

async function fetchBody(id: string): Promise<string> {
  const res = await fetch(`/api/entities/${id}/bytes`, { credentials: "same-origin" });
  if (!res.ok) throw new Error(String(res.status));
  return res.text();
}

/** A binary thing's bytes whole (plans/42): a font, a FIT file. */
async function fetchBytes(id: string): Promise<ArrayBuffer> {
  const res = await fetch(`/api/entities/${id}/bytes`, { credentials: "same-origin" });
  if (!res.ok) throw new Error(String(res.status));
  return res.arrayBuffer();
}

/** The shared records a Recast's ids name (plans/60), read beside its body; nothing when the read fails, so the renderer draws the body's own pictures. */
async function fetchPeople(id: string): Promise<Record<string, RenderRecord>> {
  try {
    const res = await fetch(`/api/entities/${id}/people`, { credentials: "same-origin" });
    return res.ok ? ((await res.json()) as { people?: Record<string, RenderRecord> }).people ?? {} : {};
  } catch {
    return {};
  }
}

/** What a page renderer gets of the thing: text as `body`, anything else as `bytes`, nothing when making a new thing; `people` for a Recast. */
type Payload = { body?: string; bytes?: ArrayBuffer; people?: Record<string, RenderRecord> };

/** A ref that always holds the latest value, updated after render as the hooks rules ask. */
/** The picture the product keeps for a thing, as renderers take it (plans/29). */
function previewFor(entity: RendererProps["entity"]): RenderPreview | undefined {
  return entity.preview_url ? { url: entity.preview_url, hash: entity.preview_hash ?? null, width: entity.preview_width ?? null, height: entity.preview_height ?? null } : undefined;
}

/** The thing's canonical page (plans/38, plans/42), as renderers take it. */
function pageFor(entity: RendererProps["entity"]): RenderPage | undefined {
  const p = entity.page;
  return p ? { url: p.url, domain: p.domain, site_name: p.site_name, rating: p.rating, rating_count: p.rating_count, embeddable: p.embeddable } : undefined;
}

function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

function useTheme(onChange: (theme: "light" | "dark") => void) {
  const cb = useLatest(onChange);
  useEffect(() => {
    const fire = () => cb.current(resolvedTheme());
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    window.addEventListener("themechange", fire);
    media?.addEventListener?.("change", fire);
    return () => {
      window.removeEventListener("themechange", fire);
      media?.removeEventListener?.("change", fire);
    };
  }, [cb]);
}

function PageRenderer({ entity, body, items, mode = "one", height, className = "", image, readonly, onMessage, focus, from, hearts, maker, share, entry }: RendererProps & { entry: Entry }) {
  const root = useRoot();
  const router = useRouter();
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<Handle | null>(null);
  const message = useLatest(onMessage);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  // A renderer that says how tall its drawing is gets that much (plans/28); the given height stays the floor so a map or a marble keeps its box.
  const [grown, setGrown] = useState<number | null>(null);
  const base = root?.renderOrigin ?? "";
  const itemsKey = items ? JSON.stringify(items.map((i) => [i.id, i.body])) : "";
  const preview = previewFor(entity);
  const page = pageFor(entity);
  // What the renderer was last given, so a theme change can hand it back.
  const given = useRef<Payload>({});
  const script = scriptFor(entry, mode);
  // The parts' reactions as the viewer last set them; the page's data wins once it changes (plans/61).
  const parts = useRef<Record<string, Reactions> | null>(hearts && mode === "one" ? hearts.parts : null);
  const partsKey = hearts && mode === "one" ? JSON.stringify(hearts.parts) : "";
  const [picking, setPicking] = useState<{ part: string; anchor: HTMLElement; mine: string | null } | null>(null);
  const paramsOf = (payload: Payload, theme: "light" | "dark"): RenderParams => ({
    media_type: entity.media_type,
    subtype: entity.subtype ?? null,
    title: entity.title ?? null,
    theme,
    mode,
    base,
    ...payload,
    ...(preview ? { preview } : {}),
    ...(page ? { page } : {}),
    ...(items ? { items } : {}),
    ...(image ? { image: true } : {}),
    ...(readonly || (parts.current && !hearts?.canReact) ? { readonly: true } : {}),
    ...(parts.current ? { parts: parts.current } : {}),
    ...(from && mode === "edit" ? { from } : {}),
    ...(maker && mode === "one" ? { maker: { name: maker.display_name ?? null, handle: maker.handle } } : {}),
    ...(share && mode === "one" ? { share: { url: share.url, title: share.title } } : {}),
    // The product always draws a renderer inside its own page: the item view has the title and the actions.
    display: "inline",
  });

  /** Sets the viewer's reaction on a part: drawn at once, then as the API answers. */
  const heartPart = useLatest(async (part: string, emoji: string | null) => {
    if (!hearts || !parts.current) return;
    const before = parts.current[part] ?? NO_REACTIONS;
    const redraw = (r: Reactions) => {
      parts.current = { ...parts.current, [part]: r };
      handle.current?.update(paramsOf(given.current, resolvedTheme()));
    };
    redraw(withMine(before, emoji));
    try {
      redraw(await sendHeart(hearts.collectionId, { item: hearts.itemId }, part, emoji));
    } catch {
      redraw(before);
    }
  });

  useEffect(() => {
    const el = host.current;
    const load = RENDERERS[script];
    if (!el || !load) return;
    let cancelled = false;
    setState("loading");
    setGrown(null);
    (async () => {
      try {
        // Making a new thing has no bytes; everything else gets them from the caller or the API: text as `body`, anything else as `bytes` (plans/42).
        let payload: Payload = {};
        if (needsBody(mode)) {
          if (body != null) payload = { body };
          else if (entity.id) payload = isTextType(entity.media_type) ? { body: await fetchBody(entity.id) } : { bytes: await fetchBytes(entity.id) };
          // A Recast's people are shared records with pictures and pages (plans/60); drawn with the body, not waited on past a failure.
          if (entity.id && entity.subtype === "DreamCast" && (mode === "one" || mode === "preview")) {
            const people = await fetchPeople(entity.id);
            if (Object.keys(people).length) payload = { ...payload, people };
          }
        }
        const mod = await load();
        if (cancelled) return;
        given.current = payload;
        handle.current = mod.default(el, paramsOf(payload, resolvedTheme()), {
          post: (m) => {
            if (m.rendered) setState("ready");
            if (typeof m.resize === "number") setGrown(m.resize);
            // An editor asks for shared records by name (plans/58); the answer goes back through update.
            if (m.lookup && mode === "edit") void answerLookup(m.lookup).then((answer: LookupAnswer) => handle.current?.update({ ...paramsOf(given.current, resolvedTheme()), lookup: answer }));
            // An editor chose the thing it is made from (plans/59): the record, with its reads, goes back as `from`.
            if (m.from && mode === "edit") void answerFrom(m.from, entity.subtype).catch(() => null).then((from) => handle.current?.update({ ...paramsOf(given.current, resolvedTheme()), from }));
            // A renderer opens a record's page (plans/60): it has no router of its own.
            if (typeof m.open === "string" && mode === "one" && /^[0-9A-Za-z_-]{1,64}$/.test(m.open)) void router.navigate({ to: "/e/$id", params: { id: m.open } });
            if (m.heart && parts.current) {
              if (m.heart.pick) setPicking({ part: m.heart.part, anchor: anchorAt(m.heart.pick), mine: parts.current[m.heart.part]?.mine ?? null });
              else if (m.heart.emoji !== undefined) void heartPart.current(m.heart.part, m.heart.emoji);
            }
            message.current?.(m);
          },
        });
      } catch {
        if (!cancelled) setState("error");
      }
    })();
    return () => {
      cancelled = true;
      handle.current?.unmount();
      handle.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity.id, entity.media_type, entity.subtype, body, itemsKey, mode, image, readonly, script, base, preview?.url, preview?.hash, page?.url, page?.embeddable, from]);

  useEffect(() => {
    handle.current?.focus?.(focus ?? null);
  }, [focus, state]);

  // The page's parts changed (a reload after a write): hand them to the drawing.
  useEffect(() => {
    if (!hearts || mode !== "one") return;
    parts.current = hearts.parts;
    handle.current?.update(paramsOf(given.current, resolvedTheme()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partsKey]);


  useTheme((theme) => {
    if (handle.current) handle.current.update(paramsOf(given.current, theme));
  });

  const boxHeight = height === undefined ? undefined : typeof height === "number" && grown !== null && grown > height ? grown : height;
  return (
    <div className={`renderer ${className}${entry.bare && mode === "one" && !/\bbare\b/.test(className) ? " bare" : ""}`} style={boxHeight !== undefined ? { height: boxHeight } : undefined} data-state={state}>
      <div ref={host} className="renderer-host" />
      {state === "error" && <p className="body-medium muted p-4">Could not load this.</p>}
      {picking && (
        <HeartPicker
          anchor={picking.anchor}
          mine={picking.mine}
          onClose={() => { picking.anchor.remove(); setPicking(null); }}
          onPick={(e) => {
            picking.anchor.remove();
            setPicking(null);
            void heartPart.current(picking.part, e === picking.mine ? null : e);
          }}
        />
      )}
    </div>
  );
}

/** A stand-in element over a box the renderer named, for the picker to sit at. */
function anchorAt(box: { left: number; top: number; width: number; height: number }): HTMLElement {
  const a = document.createElement("div");
  Object.assign(a.style, { position: "fixed", left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, pointerEvents: "none" });
  a.setAttribute("aria-hidden", "true");
  document.body.appendChild(a);
  return a;
}

function FrameRenderer({ entity, body, items, mode = "one", height = 360, className = "", onMessage, entry }: RendererProps & { entry: Entry }) {
  const root = useRoot();
  const ref = useRef<HTMLIFrameElement>(null);
  const message = useLatest(onMessage);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [grown, setGrown] = useState<number | null>(null);
  const renderOrigin = root?.renderOrigin ?? "";
  const itemsKey = items ? JSON.stringify(items.map((i) => i.id)) : "";
  const preview = previewFor(entity);
  const page = pageFor(entity);

  useEffect(() => {
    let cancelled = false;
    const frame = ref.current;
    if (!frame || !renderOrigin) return;
    let sent = false;
    let lastText: string | undefined;
    const post = (text: string | undefined) =>
      frame.contentWindow?.postMessage({ ...(text !== undefined ? { body: text } : {}), ...(preview ? { preview } : {}), ...(page ? { page } : {}), ...(items ? { items } : {}), media_type: entity.media_type, subtype: entity.subtype, title: entity.title, mode, theme: resolvedTheme(), display: "inline" }, "*");
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow || (e.origin !== "null" && e.origin !== renderOrigin)) return;
      if (e.data?.ready && !sent) send();
      if (e.data?.rendered) setState("ready");
      if (typeof e.data?.resize === "number" && height === "auto") setGrown(e.data.resize);
      // A framed editor's lookup (plans/58) is answered the same way, as the next params with `lookup` set.
      const asked = (e.data as RendererMessage | null)?.lookup;
      if (asked && mode === "edit" && typeof asked.q === "string" && typeof asked.class === "string") void answerLookup({ class: asked.class, q: asked.q }).then((answer) => frame.contentWindow?.postMessage({ ...(lastText !== undefined ? { body: lastText } : {}), media_type: entity.media_type, subtype: entity.subtype, title: entity.title, mode, theme: resolvedTheme(), display: "inline", lookup: answer }, "*"));
      const chose = (e.data as RendererMessage | null)?.from;
      if (chose && mode === "edit" && typeof chose.sameAs === "string" && typeof chose.class === "string") void answerFrom({ class: chose.class, sameAs: chose.sameAs }, entity.subtype).catch(() => null).then((from) => frame.contentWindow?.postMessage({ ...(lastText !== undefined ? { body: lastText } : {}), media_type: entity.media_type, subtype: entity.subtype, title: entity.title, mode, theme: resolvedTheme(), display: "inline", from }, "*"));
      message.current?.(e.data as RendererMessage);
    };
    const send = async () => {
      sent = true;
      try {
        const text = needsBody(mode) ? (body ?? (await fetchBody(entity.id))) : undefined;
        if (cancelled) return;
        lastText = text;
        post(text);
      } catch {
        if (!cancelled) setState("error");
      }
    };
    const onTheme = () => {
      if (sent) post(lastText);
    };
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    window.addEventListener("message", onMessage);
    window.addEventListener("themechange", onTheme);
    media?.addEventListener?.("change", onTheme);
    frame.contentWindow?.postMessage({ hello: true }, "*");
    return () => {
      cancelled = true;
      window.removeEventListener("message", onMessage);
      window.removeEventListener("themechange", onTheme);
      media?.removeEventListener?.("change", onTheme);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity.id, entity.media_type, entity.subtype, entity.title, renderOrigin, body, itemsKey, mode, height, preview?.url, preview?.hash]);

  if (!renderOrigin) return null;
  void entry;
  return (
    <div className={`renderer frame ${className}`} data-state={state} style={{ height: height === "auto" ? (grown ?? 360) : height }}>
      <iframe ref={ref} src={`${renderOrigin}/`} sandbox="allow-scripts allow-forms allow-popups" referrerPolicy="no-referrer" title={entity.title ?? "Preview"} className="size-full border-0" loading="lazy" />
      {state === "loading" && <div className="renderer-loading"><span className="body-small muted">Loading preview</span></div>}
      {state === "error" && <div className="renderer-loading"><span className="body-small muted">Could not load this.</span></div>}
    </div>
  );
}
