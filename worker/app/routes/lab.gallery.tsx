import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/lab.gallery";
import type { LabelPlacement } from "../lib/gallery/scene";
import { GALLERY_TYPES } from "../lib/gallery/types";

// A side project, not a plan-07 step: a visual proposal for the entity-type
// gallery, isometric objects on a mirrored floor, one per type from plans/04.
// Deliberately not linked from the real homepage — plans/05 already settled
// that page as friends-first with no explore surface, and this is a look at
// a different idea, for review, not a decision to replace it.

export function meta(_: Route.MetaArgs) {
  return [{ title: "Type gallery (lab) · Collections" }, { name: "robots", content: "noindex" }];
}

const SUPPORTED_COUNT = GALLERY_TYPES.filter((t) => t.supported).length;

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

      <header style={{ position: "absolute", top: 0, left: 0, right: 0, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 18px", fontSize: 14 }}>
        <Link to="/" style={{ color: "#23241f", textDecoration: "none", opacity: 0.75 }}>← Collections</Link>
        <span style={{ opacity: 0.6 }}>lab: type gallery</span>
      </header>

      <footer style={{ position: "absolute", bottom: 0, left: 0, right: 0, padding: "14px 18px", fontSize: 12, opacity: 0.65, textAlign: "center" }}>
        {SUPPORTED_COUNT} of {GALLERY_TYPES.length} types ship in v1 (place, recipe, colors, product); the rest are the
        second-wave rubric from plans/04-entity-types.md, shown dimmed. Drag to look around.
      </footer>
    </div>
  );
}
