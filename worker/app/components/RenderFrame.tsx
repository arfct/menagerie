import { useEffect, useRef, useState } from "react";
import { useRoot } from "../root";
import type { Entity } from "../lib/types";

// Renders an entity on the render origin: a sandboxed iframe without
// allow-same-origin, fed by postMessage after the bytes are fetched through
// the API (where roleFor runs). User bytes never appear inline in this
// document (plans/02, Renderers).

export function RenderFrame({ entity, height = 360, className = "" }: { entity: Pick<Entity, "id" | "media_type" | "subtype" | "title">; height?: number; className?: string }) {
  const root = useRoot();
  const ref = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const renderOrigin = root?.renderOrigin ?? "";

  useEffect(() => {
    let cancelled = false;
    const frame = ref.current;
    if (!frame || !renderOrigin) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== renderOrigin || e.source !== frame.contentWindow) return;
      if (e.data?.ready) send();
      if (e.data?.rendered) setState("ready");
    };
    const send = async () => {
      try {
        const res = await fetch(`/api/entities/${entity.id}/bytes`, { credentials: "same-origin" });
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.text();
        if (cancelled) return;
        frame.contentWindow?.postMessage({ body, media_type: entity.media_type, subtype: entity.subtype, title: entity.title }, renderOrigin);
      } catch {
        if (!cancelled) setState("error");
      }
    };
    // onMessage sets state only when a later message arrives, not during the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    window.addEventListener("message", onMessage);
    return () => {
      cancelled = true;
      window.removeEventListener("message", onMessage);
    };
  }, [entity.id, entity.media_type, entity.subtype, entity.title, renderOrigin]);

  return (
    <div className={`relative ${className}`}>
      <iframe
        ref={ref}
        title={entity.title ?? "Preview"}
        src={`${renderOrigin}/`}
        sandbox="allow-scripts allow-forms allow-popups"
        referrerPolicy="no-referrer"
        className="frame"
        style={{ height }}
      />
      {state === "loading" && <div className="absolute inset-0 grid place-items-center text-sm muted pointer-events-none">Loading preview</div>}
      {state === "error" && <div className="absolute inset-0 grid place-items-center text-sm muted">Preview unavailable</div>}
    </div>
  );
}
