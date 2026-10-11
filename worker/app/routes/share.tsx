import { useEffect, useMemo, useRef, useState } from "react";
import { isKnown } from "@menagerie/spec/catalog";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { AddFlow, type SaveResult } from "../components/AddFlow";
import { Icon } from "../components/Icon";
import { LinkPreviewCard, ShareSaved } from "../components/ShareSheet";
import { Wordmark } from "../components/Wordmark";
import { titleHead } from "../lib/meta";
import { afterWrite, sharePageQuery } from "../lib/queries";

// The share sheet (plans/16): the Add flow, hosted in a native web view that
// hands the shared payload and the person's token over window.menagerie.
// Bare of the shell; the host draws the sheet around it.

/** Version 1 of what a host sends. */
interface Payload {
  version?: number;
  token?: string;
  url?: string;
  title?: string;
  /** The page's description, when the host read the page itself. */
  description?: string;
  text?: string;
  jsonld?: string[];
  og?: Record<string, string>;
  images?: { name: string; media_type: string; base64: string }[];
  files?: { name: string; media_type: string; text: string }[];
  /** What the host can do beyond version 1: "browse" shows a page inside the sheet (plans/41). */
  capabilities?: string[];
}

interface Bridge {
  payload: Payload | null;
  listeners: ((p: Payload) => void)[];
  receive(p: Payload): void;
  send(m: Record<string, unknown>): void;
}

declare global {
  interface Window {
    menagerie?: Bridge;
    webkit?: { messageHandlers?: { menagerie?: { postMessage(m: unknown): void } } };
    MenagerieHost?: { post(json: string): void };
  }
}

/** The Chrome extension's id, as worker/src/oauth/firstparty.ts pins it (APP_IDS.chromeExtension). */
const EXTENSION_ID = "pkhcmlkoapoebkkppeiidhnbbhdjdffl";

// Defined before React mounts, so a host may call receive() at any moment;
// send() finds whichever channel the host provides.
const BRIDGE = `window.menagerie = window.menagerie || {
  payload: null, listeners: [],
  receive: function (p) { this.payload = p; this.listeners.slice().forEach(function (l) { l(p); }); },
  send: function (m) {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.menagerie) return window.webkit.messageHandlers.menagerie.postMessage(m);
    if (window.MenagerieHost) return window.MenagerieHost.post(JSON.stringify(m));
    if (window.parent !== window) window.parent.postMessage({ menagerie: m }, "*");
  }
};
// A browser extension's popup frames this page and hands it the payload by message (plans/41); only its own
// window, and only the Menagerie extensions' origins, which are also the only ones allowed to frame it.
window.addEventListener("message", function (e) {
  if (window.parent === window || e.source !== window.parent) return;
  if (e.origin !== "chrome-extension://${EXTENSION_ID}" && e.origin.indexOf("safari-web-extension://") !== 0) return;
  var host = e.data && e.data.menagerieHost;
  if (host && host.payload) window.menagerie.receive(host.payload);
});`;

/** The first object in a page's JSON-LD whose type the catalog knows (plans/18) is the thing. */

function pickJsonLd(blocks: string[] | undefined): string | null {
  for (const text of blocks ?? []) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      continue;
    }
    const queue: unknown[] = [parsed];
    while (queue.length) {
      const node = queue.shift();
      if (Array.isArray(node)) queue.push(...node);
      else if (node && typeof node === "object") {
        const o = node as Record<string, unknown>;
        const t = Array.isArray(o["@type"]) ? o["@type"][0] : o["@type"];
        if (typeof t === "string" && isKnown(t)) return JSON.stringify(o);
        if (o["@graph"]) queue.push(o["@graph"]);
        if (o.mainEntity) queue.push(o.mainEntity);
      }
    }
  }
  return null;
}

function toFile(name: string, mediaType: string, base64: string): File {
  const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
  return new File([bytes], name, { type: mediaType });
}

export const Route = createFileRoute("/share")({
  loader: ({ context }) => context.queryClient.fetchQuery(sharePageQuery),
  head: () => titleHead("Save to Menagerie", true),
  component: Share,
});

function Share() {
  const { signedIn, collections, origin } = Route.useLoaderData();
  const router = useRouter();
  const queryClient = useQueryClient();
  // A payload the host sent before React mounted is already on the bridge.
  const [payload, setPayload] = useState<Payload | null>(() => (typeof window !== "undefined" ? (window.menagerie?.payload ?? null) : null));
  const [exchangeFailed, setExchangeFailed] = useState(false);
  const exchanging = useRef(false);
  const [result, setResult] = useState<SaveResult | null>(null);

  // Listen for a payload, then tell the host we are ready.
  useEffect(() => {
    const bridge = window.menagerie;
    if (!bridge) return;
    const on = (p: Payload) => setPayload(p);
    bridge.listeners.push(on);
    bridge.send({ type: "ready", version: 1 });
    return () => {
      bridge.listeners = bridge.listeners.filter((l) => l !== on);
    };
  }, []);

  // No session yet: the host's token becomes one (plans/16, Session from a token).
  useEffect(() => {
    if (signedIn || !payload?.token || exchanging.current) return;
    exchanging.current = true;
    fetch("/api/auth/session", { method: "POST", credentials: "same-origin", headers: { authorization: `Bearer ${payload.token}` } })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        void afterWrite(queryClient, router, "all");
      })
      .catch(() => setExchangeFailed(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, payload]);

  // A URL goes to the server with the page the host read, so the server picks the thing, its identifiers, and its image;
  // structured data with no URL is pasted as it is.
  const initial = useMemo(() => (payload ? (payload.url ?? pickJsonLd(payload.jsonld) ?? payload.text ?? "") : ""), [payload]);
  const page = useMemo(() => (payload?.url ? { url: payload.url, title: payload.title, description: payload.description, og: payload.og, jsonld: payload.jsonld } : null), [payload]);
  const files = useMemo(() => {
    if (!payload) return [];
    const images = (payload.images ?? []).map((i) => toFile(i.name, i.media_type, i.base64));
    const texts = (payload.files ?? []).map((f) => new File([f.text], f.name, { type: f.media_type }));
    return [...images, ...texts];
  }, [payload]);
  const send = (m: Record<string, unknown>) => window.menagerie?.send(m);

  // A share saves to Saved first, the way a new bookmark lands in its default folder; the saved view moves it from there (plans/40).
  const saved = collections.find((c) => c.kind === "saved") ?? null;

  let body: React.ReactNode;
  if (result) {
    body = <ShareSaved result={result} collections={collections} origin={origin} send={send} />;
  } else if (!payload) {
    body = <p className="body-medium muted">Connecting…</p>;
  } else if (!signedIn) {
    body = payload.token && !exchangeFailed ? (
      <p className="body-medium muted">Signing in…</p>
    ) : (
      <div className="flex flex-col gap-3">
        <p className="body-large">Sign in to Menagerie first.</p>
        <p className="body-medium muted">Open the app, sign in once, and share again.</p>
        <div className="flex gap-2">
          <button type="button" className="btn btn-filled" onClick={() => send({ type: "signin" })}>Open Menagerie</button>
          <button type="button" className="btn btn-text" onClick={() => send({ type: "cancel" })}>Cancel</button>
        </div>
      </div>
    );
  } else if (!initial && files.length === 0) {
    body = (
      <div className="flex flex-col gap-3">
        <p className="body-large">Nothing to save.</p>
        <button type="button" className="btn btn-text self-start" onClick={() => send({ type: "cancel" })}>Close</button>
      </div>
    );
  } else {
    body = <AddFlow key={initial || files.map((f) => f.name).join(",")} variant="composer" bare collections={collections} inCollection={saved} announce={false} initial={initial} initialFiles={files} initialPage={page} onDone={setResult} />;
  }

  // A host that can show a page inside the sheet makes the preview a way to browse it (plans/41).
  const browse = payload?.capabilities?.includes("browse") ? (url: string) => send({ type: "browse", url }) : undefined;

  return (
    <main className="share-page page max-w-2xl pt-4">
      <script dangerouslySetInnerHTML={{ __html: BRIDGE }} />
      <header className="mb-4 flex items-center gap-3">
        <Wordmark />
        <span className="grow" />
        {!result && <button type="button" className="btn btn-text btn-sm" aria-label="Cancel" onClick={() => send({ type: "cancel" })}><Icon name="close" /></button>}
      </header>
      {/* What the phone passed in, drawn the way iOS draws a link (plans/40). */}
      {payload?.url && <div className="mb-3"><LinkPreviewCard link={payload} onBrowse={browse} /></div>}
      {body}
    </main>
  );
}
