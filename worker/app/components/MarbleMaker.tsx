import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { MARBLE_VERSION, marbleName, marbleParams, type MarbleSpec, type MarbleStyle } from "../lib/marble/params";
import { surfaceColor } from "../lib/theme";

// Making a marble in the Add composer (plans/12): pick a color, shuffle the
// seed until one looks right, and optionally fix the style. The marble turns
// live beside the controls; drag it to look around it.

const STYLES: { value: MarbleStyle | null; label: string }[] = [
  { value: null, label: "Any" },
  { value: "swirl", label: "Swirl" },
  { value: "catseye", label: "Cat's eye" },
  { value: "ribbon", label: "Ribbon" },
];
const STARTERS = ["#2563eb", "#1f5a3f", "#dc2626", "#f59e0b", "#7c3aed", "#0891b2", "#db2777", "#ea580c"];

const randomSeed = () => Math.floor(Math.random() * 0x100000000);

export function MarbleMaker({ onSave, onCancel, busy }: { onSave: (spec: MarbleSpec, title: string) => void; onCancel: () => void; busy?: boolean }) {
  const [color, setColor] = useState(() => STARTERS[Math.floor(Math.random() * STARTERS.length)]!);
  const [seed, setSeed] = useState(randomSeed);
  const [style, setStyle] = useState<MarbleStyle | null>(null);
  const spec: MarbleSpec = { color, seed, ...(style && { style }), v: MARBLE_VERSION };
  const view = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(spec);

  useEffect(() => {
    const container = view.current;
    if (!container) return;
    let cancelled = false;
    let handle: { dispose(): void } | undefined;
    import("../lib/marble/scene").then(({ mountMarbles }) => {
      if (cancelled) return;
      handle = mountMarbles(container, [JSON.parse(key) as MarbleSpec], { drag: true, transparent: true, floor: surfaceColor(), margin: 0.84 });
    });
    return () => {
      cancelled = true;
      handle?.dispose();
    };
  }, [key]);

  const p = marbleParams(spec);
  const name = marbleName(spec);
  return (
    <div className="marble-maker">
      <div ref={view} className="marble-view" aria-label={`${name}, drawn live. Drag to turn it.`} role="img" />
      <div className="flex min-w-0 flex-col gap-4">
        <div>
          <p className="kind">New marble</p>
          <p className="title-serif mt-1 text-[26px] leading-tight">{name}</p>
          <p className="body-small muted mt-1">{p.swirls === 1 ? "One color" : "Two colors"}, {p.baseKind === "milk" ? "on milky glass" : p.baseKind === "clear" ? "in clear glass" : "on a pale base"}. Seed {seed}.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="marble-swatch" style={{ background: color }}>
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Color" />
          </label>
          {STARTERS.map((c) => (
            <button key={c} type="button" className="marble-dot" style={{ background: c }} aria-label={`Use ${c}`} aria-pressed={c === color} onClick={() => setColor(c)} />
          ))}
        </div>
        <div className="chip-row" role="group" aria-label="Style">
          {STYLES.map((s) => (
            <button key={s.label} type="button" className="chip" aria-pressed={style === s.value} onClick={() => setStyle(s.value)}>{s.label}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-tonal" onClick={() => setSeed(randomSeed())} disabled={busy}><Icon name="shuffle" />Shuffle</button>
          <span className="grow" />
          <button type="button" className="btn btn-text" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="btn btn-filled" onClick={() => onSave(spec, name)} disabled={busy}>Save</button>
        </div>
      </div>
    </div>
  );
}
