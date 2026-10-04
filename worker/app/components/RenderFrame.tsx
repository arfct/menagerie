import { useEffect, useRef, useState } from "react";
import { useRoot } from "../root";
import type { Entity } from "../lib/types";
import { resolvedTheme } from "../lib/theme";

// Renders an entity on the render origin: a sandboxed iframe without
// allow-same-origin, fed by postMessage after the bytes are fetched through
// the API (where roleFor runs). User bytes never appear inline in this
// document (plans/02, Renderers). The resolved theme travels in params and
// is re-sent when it changes (plans/09, Color).

export function RenderFrame({ entity, body, height = 360, className = "" }: { entity: Pick<Entity, "id" | "media_type" | "subtype" | "title">; body?: string; height?: number | string; className?: string }) {
  const root = useRoot();
  const ref = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const renderOrigin = root?.renderOrigin ?? "";

  useEffect(() => {
    let cancelled = false;
    const frame = ref.current;
    if (!frame || !renderOrigin) return;
    let sent = false;
    let lastText: string | undefined;
    const post = (text: string) => frame.contentWindow?.postMessage({ body: text, media_type: entity.media_type, subtype: entity.subtype, title: entity.title, theme: resolvedTheme() }, "*");
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow || (e.origin !== "null" && e.origin !== renderOrigin)) return;
      if (e.data?.ready && !sent) send();
      if (e.data?.rendered) setState("ready");
    };
    const send = async () => {
      sent = true;
      try {
        let text = body;
        if (text === undefined) {
          const res = await fetch(`/api/entities/${entity.id}/bytes`, { credentials: "same-origin" });
          if (!res.ok) throw new Error(String(res.status));
          text = await res.text();
        }
        if (cancelled) return;
        lastText = text;
        post(text);
      } catch {
        if (!cancelled) setState("error");
      }
    };
    const onTheme = () => {
      if (lastText !== undefined) post(lastText);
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
  }, [entity.id, entity.media_type, entity.subtype, entity.title, renderOrigin, body]);

  return (
    <div className={`relative ${className}`}>
      <iframe ref={ref} title={entity.title ?? "Preview"} src={`${renderOrigin}/`} sandbox="allow-scripts allow-forms allow-popups" referrerPolicy="no-referrer" className="frame" style={{ height }} />
      {state === "loading" && <div className="absolute inset-0 grid place-items-center body-medium muted pointer-events-none">Loading preview</div>}
      {state === "error" && <div className="absolute inset-0 grid place-items-center body-medium muted">Preview unavailable</div>}
    </div>
  );
}
