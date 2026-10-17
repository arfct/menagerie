import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { LabelPlacement } from "../lib/gallery/scene";
import { titleHead } from "../lib/meta";
import { Link } from "../lib/nav";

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
//
// Plan 46's experiment, color as place, adds three more switches:
// ?color=type|accent|object|solid (what an object's color means; solid
// shows the white model on hover), ?span=warm|wheel
// (the field's hues), ?order=rank|hue (the grid and spiral sorted by
// their accents' hues), ?fill=on|off (the grid repeated to the edges), and ?axes=one|two (one
// gradient, or a wheel across both axes of the floor).

const LAYOUTS = ["grid", "infinite", "phyllotaxis"] as const;
type Layout = (typeof LAYOUTS)[number];
const SWITCHES = {
  layout: LAYOUTS,
  color: ["type", "accent", "object", "solid"],
  span: ["warm", "wheel"],
  order: ["rank", "hue"],
  fill: ["on", "off"],
  axes: ["one", "two"],
} as const;
type Search = { [K in keyof typeof SWITCHES]?: (typeof SWITCHES)[K][number] };
// The infinite field packed closer than the homepage's, so the color field reads (plans/46); each object keeps its size.
const INFINITE_SPACING = 0.7;

const pick = <K extends keyof typeof SWITCHES>(key: K, v: unknown) =>
  ((SWITCHES[key] as readonly string[]).includes(String(v)) ? v : undefined) as Search[K];

export const Route = createFileRoute("/lab/gallery")({
  validateSearch: (s: Record<string, unknown>): Search => ({ layout: pick("layout", s.layout), color: pick("color", s.color), span: pick("span", s.span), order: pick("order", s.order), fill: pick("fill", s.fill), axes: pick("axes", s.axes) }),
  head: () => titleHead("Type gallery (lab) · Menagerie", true),
  component: LabGallery,
});

function LabGallery() {
  const search = Route.useSearch();
  const layout: Layout = search.layout ?? "grid";
  const { color = "type", span = "warm", order = "rank", fill = "on", axes = "one" } = search;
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
      handle = createGallery(container, setLabels, { layout, color, span, order, fill: fill === "on", axes, ...(layout === "infinite" ? { spacing: INFINITE_SPACING } : {}) });
      setReady(true);
    });
    return () => {
      cancelled = true;
      handle?.dispose();
    };
  }, [layout, color, span, order, fill, axes]);
  const current: Required<Search> = { layout, color, span, order, fill, axes };
  const href = (key: keyof Search, value: string) => `/lab/gallery?${new URLSearchParams({ ...current, [key]: value }).toString()}`;

  return (
    <div style={{ position: "fixed", inset: 0, background: "#eceee4", color: "#23241f" }}>
      <div ref={containerRef} style={{ position: "absolute", inset: 0 }} aria-hidden={!ready} />
      <nav aria-label="Switches" style={{ position: "absolute", left: 24, top: 20, display: "flex", flexDirection: "column", gap: 6, fontSize: 14, zIndex: 1 }}>
        {(Object.keys(SWITCHES) as (keyof Search)[]).map((key) => (
          <div key={key} style={{ display: "flex", gap: 16 }}>
            <span style={{ color: "#8a8d82", width: 52 }}>{key}</span>
            {SWITCHES[key].map((value) => (
              <Link key={value} to={href(key, value)} replace style={{ color: value === current[key] ? "#1f5a3f" : "#565a4f", fontWeight: value === current[key] ? 600 : 400, textTransform: "capitalize" }}>{value}</Link>
            ))}
          </div>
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
