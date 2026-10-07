import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { marbleParams, type MarbleSpec, type MarbleStyle } from "@menagerie/renderers/marble";
import { titleHead } from "../lib/meta";

// A lab page for the marble type: one marble up close, drawn from a color
// and a seed, and a tray of its siblings (the same color, the next seeds).
// Pick one from the tray to bring it up close. The spec under the controls
// is all a saved marble would store.

export const Route = createFileRoute("/lab/marbles")({
  head: () => titleHead("Marbles (lab) · Menagerie", true),
  component: LabMarbles,
});

const STYLES: ("auto" | MarbleStyle)[] = ["auto", "swirl", "catseye", "ribbon"];
const CLASSICS = ["#1f5a3f", "#2563eb", "#dc2626", "#f59e0b", "#7c3aed", "#0891b2", "#111827", "#db2777", "#65a30d", "#ea580c"];

function useMarbles(specs: MarbleSpec[], opts: { columns?: number; drag?: boolean; onSelect?: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(specs);
  const select = useRef(opts.onSelect);
  useEffect(() => {
    select.current = opts.onSelect;
  });
  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    let cancelled = false;
    let handle: { dispose(): void } | undefined;
    if (import.meta.env.SSR) return;
    import("@menagerie/renderers/marble-scene").then(({ mountMarbles }) => {
      if (cancelled) return;
      handle = mountMarbles(container, JSON.parse(key) as MarbleSpec[], { columns: opts.columns, drag: opts.drag, onSelect: (i) => select.current?.(i) });
    });
    return () => {
      cancelled = true;
      handle?.dispose();
    };
  }, [key, opts.columns, opts.drag]);
  return ref;
}

function LabMarbles() {
  const [color, setColor] = useState("#2563eb");
  const [seed, setSeed] = useState(7);
  const [style, setStyle] = useState<"auto" | MarbleStyle>("auto");
  const [swirls, setSwirls] = useState<"auto" | "1" | "2">("auto");
  const [mixed, setMixed] = useState(false);

  const spec: MarbleSpec = useMemo(() => ({ color, seed, ...(style !== "auto" && { style }), ...(swirls !== "auto" && { swirls: Number(swirls) as 1 | 2 }) }), [color, seed, style, swirls]);
  const tray: MarbleSpec[] = useMemo(
    () => Array.from({ length: 15 }, (_, i) => ({ ...spec, color: mixed ? CLASSICS[i % CLASSICS.length]! : color, seed: seed + i + 1 })),
    [spec, color, seed, mixed],
  );
  const params = marbleParams(spec);
  const hero = useMarbles([spec], { columns: 1, drag: true });
  const grid = useMarbles(tray, { columns: 5, onSelect: (i) => { setColor(tray[i]!.color); setSeed(tray[i]!.seed); } });

  const label = { fontSize: 12, letterSpacing: "0.08em", textTransform: "uppercase" as const, color: "#565a4f" };
  return (
    <div style={{ position: "fixed", inset: 0, display: "grid", gridTemplateColumns: "380px 1fr", background: "#eceee4", color: "#23241f", fontFamily: "Instrument Sans, system-ui" }}>
      <aside style={{ display: "flex", flexDirection: "column", gap: 20, padding: "24px 28px", overflowY: "auto", borderRight: "1px solid #d9dbcf" }}>
        <h1 style={{ fontFamily: "Libre Baskerville, serif", fontStyle: "italic", fontSize: 28, color: "#1f5a3f", margin: 0 }}>marbles.</h1>
        <div ref={hero} style={{ width: "100%", aspectRatio: "1", borderRadius: 24, overflow: "hidden" }} />
        <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "12px 16px", alignItems: "center" }}>
          <span style={label}>Color</span>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ width: 64, height: 32, border: 0, background: "none" }} />
          <span style={label}>Seed</span>
          <span style={{ display: "flex", gap: 8 }}>
            <input type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value) || 0)} style={{ width: 96, padding: "4px 8px", borderRadius: 8, border: "1px solid #c9cbbf", background: "#f6f7f1" }} />
            <button type="button" onClick={() => setSeed(Math.floor(Math.random() * 100000))} style={{ padding: "4px 12px", borderRadius: 8, border: "1px solid #c9cbbf", background: "#f6f7f1" }}>Shuffle</button>
          </span>
          <span style={label}>Style</span>
          <select value={style} onChange={(e) => setStyle(e.target.value as "auto" | MarbleStyle)} style={{ padding: "4px 8px", borderRadius: 8 }}>
            {STYLES.map((s) => <option key={s} value={s}>{s === "catseye" ? "cat's eye" : s}</option>)}
          </select>
          <span style={label}>Colors</span>
          <select value={swirls} onChange={(e) => setSwirls(e.target.value as "auto" | "1" | "2")} style={{ padding: "4px 8px", borderRadius: 8 }}>
            <option value="auto">auto</option><option value="1">one</option><option value="2">two</option>
          </select>
          <span style={label}>Tray</span>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}><input type="checkbox" checked={mixed} onChange={(e) => setMixed(e.target.checked)} />Mixed colors</label>
        </div>
        <div>
          <p style={{ ...label, margin: "0 0 6px" }}>Saved spec</p>
          <pre style={{ margin: 0, padding: 12, borderRadius: 12, background: "#f6f7f1", fontSize: 12 }}>{JSON.stringify(spec, null, 2)}</pre>
        </div>
        <div>
          <p style={{ ...label, margin: "0 0 6px" }}>Drawn from the seed</p>
          <pre style={{ margin: 0, padding: 12, borderRadius: 12, background: "#f6f7f1", fontSize: 12, whiteSpace: "pre-wrap" }}>
            {`style ${params.style}, base ${params.baseKind}\n${params.swirls} ${params.swirls === 1 ? "color" : "colors"}, twist ${params.twist.toFixed(2)} turns\n${params.vanes ? `${params.vanes} vanes` : `${params.bands} band ${params.bands === 1 ? "repeat" : "repeats"}`}${params.lattice ? `, ${params.lattice} threads` : ""}`}
          </pre>
        </div>
      </aside>
      <div ref={grid} style={{ position: "relative", minWidth: 0 }} />
    </div>
  );
}
