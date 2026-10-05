// Marble renderer for application/vnd.menagerie.marble+json (plans/12,
// plans/13): the record is a color and a seed, and the marble is drawn from
// it live. One: the marble up close; drag to turn it. Many: a tray of a
// collection's marbles, in order; pick one to open it. Preview: a still on
// a clear background, drawn once through one shared context so a grid of
// forty costs forty pictures, not forty WebGL contexts. Edit: the maker,
// a tray of random marbles to choose from (the options stay hidden for
// now), posting the chosen one as the draft.
import { MARBLE_VERSION, marbleName, marbleParams, parseMarble } from "../../worker/app/lib/marble/params.ts";
import { drawMarbleStill, mountMarbles } from "../../worker/app/lib/marble/scene.ts";
import { el, ensureStyle, isDark, tokenHex } from "./el.js";

const CSS = `
.r-marble { position: relative; width: 100%; height: 100%; min-height: 200px; font-family: inherit; color: inherit; }
.r-marble .stage { position: absolute; inset: 0; }
.r-marble .caption { position: absolute; left: 0; right: 0; bottom: 8px; margin: 0; text-align: center; font-size: 13px; opacity: 0.7; pointer-events: none; }
.r-marble.preview { min-height: 0; }
.r-marble.preview img { display: block; width: 100%; height: 100%; object-fit: contain; }
.r-marble.edit { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 24px; align-items: center; min-height: 0; }
.r-marble.edit .side { display: flex; flex-direction: column; gap: 12px; align-items: flex-start; }
.r-marble.edit .view { width: 200px; aspect-ratio: 1; cursor: grab; }
.r-marble.edit .kind { font-size: 11px; line-height: 16px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--md-on-surface-variant, #565a4f); margin: 0; }
.r-marble.edit .name { font-family: "Libre Baskerville", Georgia, serif; font-style: italic; font-size: 26px; line-height: 1.2; margin: 0; }
.r-marble.edit .about { font-size: 12px; line-height: 16px; margin: 0; color: var(--md-on-surface-variant, #565a4f); }
.r-marble.edit .tray { width: 100%; aspect-ratio: 5 / 3; min-height: 180px; cursor: pointer; }
.r-marble.edit .shuffle { display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 20px; border: 0; border-radius: 9999px; background: var(--md-secondary-container, #d9e8de); color: var(--md-on-secondary-container, #0f3a27); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
@media (max-width: 639px) { .r-marble.edit { grid-template-columns: 1fr; justify-items: center; } .r-marble.edit .side { align-items: center; } .r-marble.edit .tray { width: 100%; } }
`;

const STARTERS = ["#2563eb", "#1f5a3f", "#dc2626", "#f59e0b", "#7c3aed", "#0891b2", "#db2777", "#ea580c"];
const randomSeed = () => Math.floor(Math.random() * 0x100000000);

function specOf(body) {
  if (!body) return null;
  try {
    const r = parseMarble(JSON.parse(body));
    return "spec" in r ? r.spec : null;
  } catch {
    return null;
  }
}

function describe(spec) {
  const p = marbleParams(spec);
  const glass = p.baseKind === "milk" ? "milky glass" : p.baseKind === "clear" ? "clear glass" : "a pale base";
  const style = { swirl: "Swirl", catseye: "Cat's eye", ribbon: "Ribbon core" }[p.style];
  return { p, glass, style };
}

export default function mount(host, params, port) {
  ensureStyle("marble", CSS);
  let scene = null;
  let trayScene = null;
  let objectUrl = null;

  const floorOf = (p) => tokenHex(host, "--md-surface", isDark(p) ? 0x121511 : 0xeceee4);

  const one = (p) => {
    const spec = specOf(p.body);
    if (!spec) return host.replaceChildren(el("p.r-marble", "This marble's record could not be read."));
    const { p: mp, glass, style } = describe(spec);
    const stage = el("div.stage");
    host.replaceChildren(el("div.r-marble", [stage, el("p.caption", `${style}, ${mp.swirls === 1 ? "one color" : "two colors"} in ${glass} · seed ${spec.seed}`)]));
    scene = mountMarbles(stage, [spec], { drag: true, transparent: true, floor: floorOf(p), margin: 0.72 });
    port.post({ rendered: true });
  };

  const many = (p) => {
    const items = (p.items ?? []).map((it) => ({ id: it.id, spec: specOf(it.body) })).filter((it) => it.spec);
    const stage = el("div.stage");
    host.replaceChildren(el("div.r-marble", [stage]));
    if (items.length === 0) return;
    scene = mountMarbles(stage, items.map((it) => it.spec), { columns: Math.ceil(Math.sqrt(items.length)), transparent: true, floor: floorOf(p), margin: 0.88, onSelect: (i) => port.post({ select: items[i].id }) });
    port.post({ rendered: true });
  };

  const preview = (p) => {
    const spec = specOf(p.body);
    const root = el("div.r-marble.preview");
    host.replaceChildren(root);
    if (!spec) return;
    drawMarbleStill(spec, 512).then((blob) => {
      if (!host.contains(root)) return;
      objectUrl = URL.createObjectURL(blob);
      root.replaceChildren(el("img", { src: objectUrl, alt: "" }));
      port.post({ rendered: true });
      if (p.image) port.post({ image: blob });
    }).catch(() => undefined);
  };

  /** A tray of fifteen marbles in mixed colors, each from its own seed. */
  const randomTray = (n) => Array.from({ length: n }, (_, i) => ({ color: STARTERS[(i + Math.floor(Math.random() * STARTERS.length)) % STARTERS.length], seed: randomSeed(), v: MARBLE_VERSION }));

  const edit = (p) => {
    const start = specOf(p.body);
    // Editing keeps the marble itself first in the tray; making starts from fifteen strangers.
    let tray = start ? [{ ...start }, ...randomTray(14)] : randomTray(15);
    let chosen = 0;
    const view = el("div.view");
    const name = el("p.name");
    const about = el("p.about");
    const grid = el("div.tray", { role: "listbox", "aria-label": "Marbles to choose from" });
    const shuffle = el("button.shuffle", { type: "button", onclick: () => { if (p.readonly) return; tray = start ? [tray[chosen], ...randomTray(14)] : randomTray(15); chosen = 0; drawTray(); draw(); } }, "Shuffle");
    host.replaceChildren(el("div.r-marble.edit", [
      el("div.side", [el("p.kind", start ? "Marble" : "Choose a marble"), view, name, about]),
      el("div.side", [grid, shuffle]),
    ]));
    const drawTray = () => {
      trayScene?.dispose();
      trayScene = mountMarbles(grid, tray, { columns: 5, transparent: true, floor: floorOf(p), margin: 0.9, onSelect: (i) => { if (p.readonly) return; chosen = i; draw(); } });
    };
    const draw = () => {
      const s = tray[chosen];
      const { p: mp } = describe(s);
      name.textContent = marbleName(s);
      about.textContent = `${mp.swirls === 1 ? "One color" : "Two colors"}, ${mp.baseKind === "milk" ? "on milky glass" : mp.baseKind === "clear" ? "in clear glass" : "on a pale base"}.`;
      scene?.dispose();
      scene = mountMarbles(view, [s], { drag: true, transparent: true, floor: floorOf(p), margin: 0.84 });
      port.post({ draft: { body: JSON.stringify(s), title: marbleName(s) } });
    };
    drawTray();
    draw();
    port.post({ rendered: true });
  };

  const draw = (p) => {
    scene?.dispose();
    scene = null;
    trayScene?.dispose();
    trayScene = null;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    if (p.mode === "many") many(p);
    else if (p.mode === "preview") preview(p);
    else if (p.mode === "edit") edit(p);
    else one(p);
  };
  draw(params);
  return {
    update: draw,
    unmount() {
      scene?.dispose();
      trayScene?.dispose();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      host.replaceChildren();
    },
  };
}
