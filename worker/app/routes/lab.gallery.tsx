import { useEffect, useRef, useState } from "react";
import type { Route } from "./+types/lab.gallery";
import type { LabelPlacement } from "../lib/gallery/scene";

// A side project, not a plan-07 step: a visual proposal for the entity-type
// gallery, isometric objects on a mirrored floor, one per type from plans/04.
// Deliberately not linked from the real homepage — plans/05 already settled
// that page as friends-first with no explore surface, and this is a look at
// a different idea, for review, not a decision to replace it.
//
// Presentation follows the reference screenshot: the grid and its per-item
// labels are the whole page, no surrounding chrome or caption text.

export function meta(_: Route.MetaArgs) {
  return [{ title: "Type gallery (lab) · Collections" }, { name: "robots", content: "noindex" }];
}

export default function LabGallery() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [labels, setLabels] = useState<LabelPlacement[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let handle: { dispose(): void } | undefined;
    import("../lib/gallery/scene").then(({ createGallery }) => {
      if (cancelled || !container) return;
      handle = createGallery(container, setLabels);
      setReady(true);
    });
    return () => {
      cancelled = true;
      handle?.dispose();
    };
  }, []);

  return (
    <div style={{ position: "fixed", inset: 0, background: "#eceee4", color: "#23241f" }}>
      <div ref={containerRef} style={{ position: "absolute", inset: 0 }} aria-hidden={!ready} />

      {labels.map((l) => (
        <div
          key={l.key}
          style={{
            position: "absolute",
            left: l.x,
            top: l.y,
            transform: "translate(-50%, -100%)",
            pointerEvents: "none",
            opacity: l.visible ? (l.supported ? 1 : 0.55) : 0,
            transition: "opacity 120ms linear",
            whiteSpace: "nowrap",
          }}
        >
          <span
            style={{
              display: "inline-block",
              padding: "3px 9px",
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 500,
              background: l.supported ? "#1c1917" : "rgba(28,25,23,0.55)",
              color: "#faf9f5",
              marginBottom: 4,
            }}
          >
            {l.label}
            {!l.supported && <span style={{ opacity: 0.7 }}> · soon</span>}
          </span>
        </div>
      ))}
    </div>
  );
}
