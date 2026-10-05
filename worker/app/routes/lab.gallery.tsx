import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { Route } from "./+types/lab.gallery";
import type { LabelPlacement } from "../lib/gallery/scene";

// A side project, not a plan-07 step: a visual proposal for the entity-type
// gallery, isometric objects on a mirrored floor, one per type from plans/04.
// Deliberately not linked from the real homepage — plans/05 already settled
// that page as friends-first with no explore surface, and this is a look at
// a different idea, for review, not a decision to replace it.
//
// Presentation follows the reference screenshot: the grid and its per-item
// labels are the whole page, no surrounding chrome or caption text. A small
// switcher tries the layouts side by side (?layout=grid|infinite|phyllotaxis):
// infinite repeats every type in rows that scroll without end, and
// phyllotaxis sets them on a golden-angle spiral around the mark.

const LAYOUTS = ["grid", "infinite", "phyllotaxis"] as const;
type Layout = (typeof LAYOUTS)[number];

export function meta(_: Route.MetaArgs) {
  return [{ title: "Type gallery (lab) · Menagerie" }, { name: "robots", content: "noindex" }];
}

export default function LabGallery() {
  const [params] = useSearchParams();
  const asked = params.get("layout");
  const layout: Layout = (LAYOUTS as readonly string[]).includes(asked ?? "") ? (asked as Layout) : "grid";
  const containerRef = useRef<HTMLDivElement>(null);
  const [labels, setLabels] = useState<LabelPlacement[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let handle: { dispose(): void } | undefined;
    if (import.meta.env.SSR) return;
    import("../lib/gallery/scene").then(({ createGallery }) => {
      if (cancelled || !container) return;
      handle = createGallery(container, setLabels, { layout });
      setReady(true);
    });
    return () => {
      cancelled = true;
      handle?.dispose();
    };
  }, [layout]);

  return (
    <div style={{ position: "fixed", inset: 0, background: "#eceee4", color: "#23241f" }}>
      <div ref={containerRef} style={{ position: "absolute", inset: 0 }} aria-hidden={!ready} />
      <nav aria-label="Layout" style={{ position: "absolute", left: 24, top: 20, display: "flex", gap: 16, fontSize: 14, zIndex: 1 }}>
        {LAYOUTS.map((l) => (
          <Link key={l} to={`?layout=${l}`} replace style={{ color: l === layout ? "#1f5a3f" : "#565a4f", fontWeight: l === layout ? 600 : 400, textTransform: "capitalize" }}>{l}</Link>
        ))}
      </nav>

      {labels.filter((l) => l.visible && l.hovered).map((l) => (
        <div
          key={l.key}
          style={{
            position: "absolute",
            left: l.x,
            top: l.y,
            transform: "translate(-50%, -100%)",
            pointerEvents: "none",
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
              background: "#1c1917",
              color: "#faf9f5",
              marginBottom: 4,
            }}
          >
            {l.label}
          </span>
        </div>
      ))}
    </div>
  );
}
