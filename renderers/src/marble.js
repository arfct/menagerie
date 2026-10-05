// Marble renderer for application/vnd.menagerie.marble+json (plans/12,
// plans/13): the record is a color and a seed, and the marble is drawn from
// it live. One: the marble up close; drag to turn it. Many: a tray of a
// collection's marbles, in order; pick one to open it. Preview: a still on
// a clear background, drawn once through one shared context so a grid of
// forty costs forty pictures, not forty WebGL contexts. Edit: the maker,
// with a color, a seed to shuffle, and a style, posting a draft as it goes.
import { MARBLE_VERSION, marbleName, marbleParams, parseMarble } from "../../worker/app/lib/marble/params.ts";
import { drawMarbleStill, mountMarbles } from "../../worker/app/lib/marble/scene.ts";
import { el, ensureStyle, isDark, tokenHex } from "./el.js";

const CSS = `
.r-marble { position: relative; width: 100%; height: 100%; min-height: 200px; font-family: inherit; color: inherit; }
.r-marble .stage { position: absolute; inset: 0; }
.r-marble .caption { position: absolute; left: 0; right: 0; bottom: 8px; margin: 0; text-align: center; font-size: 13px; opacity: 0.7; pointer-events: none; }
.r-marble.preview { min-height: 0; }
.r-marble.preview img { display: block; width: 100%; height: 100%; object-fit: contain; }
.r-marble.edit { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 24px; align-items: center; min-height: 0; }
.r-marble.edit .view { width: 220px; aspect-ratio: 1; cursor: grab; }
.r-marble.edit .controls { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
.r-marble.edit .kind { font-size: 11px; line-height: 16px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; color: var(--md-on-surface-variant, #565a4f); margin: 0; }
.r-marble.edit .name { font-family: "Libre Baskerville", Georgia, serif; font-style: italic; font-size: 26px; line-height: 1.2; margin: 4px 0 0; }
.r-marble.edit .about { font-size: 12px; line-height: 16px; margin: 4px 0 0; color: var(--md-on-surface-variant, #565a4f); }
.r-marble.edit .colors { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.r-marble.edit .swatch { position: relative; width: 40px; height: 40px; border-radius: 9999px; box-shadow: inset 0 0 0 1px rgba(0,0,0,0.12); cursor: pointer; }
.r-marble.edit .swatch input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; height: 100%; }
.r-marble.edit .dot { width: 24px; height: 24px; border-radius: 9999px; border: 0; padding: 0; cursor: pointer; box-shadow: inset 0 0 0 1px rgba(0,0,0,0.12); }
.r-marble.edit .dot[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--menu-surface, #f6f7f1), 0 0 0 4px var(--md-primary, #1f5a3f); }
.r-marble.edit .chips { display: flex; gap: 8px; flex-wrap: wrap; }
.r-marble.edit .chip { display: inline-flex; align-items: center; height: 32px; padding: 0 14px; border-radius: 10px; border: 0; box-shadow: inset 0 0 0 1px var(--md-outline-variant, #c9cbbf); background: transparent; color: var(--md-on-surface-variant, #565a4f); font: inherit; font-size: 14px; font-weight: 500; cursor: pointer; }
.r-marble.edit .chip[aria-pressed="true"] { color: var(--md-primary, #1f5a3f); box-shadow: inset 0 0 0 1px var(--md-primary, #1f5a3f); font-weight: 600; }
.r-marble.edit .shuffle { display: inline-flex; align-items: center; gap: 6px; align-self: flex-start; height: 40px; padding: 0 20px; border: 0; border-radius: 9999px; background: var(--md-secondary-container, #d9e8de); color: var(--md-on-secondary-container, #0f3a27); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
@media (max-width: 639px) { .r-marble.edit { grid-template-columns: 1fr; justify-items: center; } .r-marble.edit .controls { width: 100%; } }
`;

const STYLES = [[null, "Any"], ["swirl", "Swirl"], ["catseye", "Cat's eye"], ["ribbon", "Ribbon"]];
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

  const edit = (p) => {
    const start = specOf(p.body);
    let color = start?.color ?? STARTERS[Math.floor(Math.random() * STARTERS.length)];
    let seed = start?.seed ?? randomSeed();
    let style = start?.style ?? null;
    const view = el("div.view");
    const name = el("p.name");
    const about = el("p.about");
    const picker = el("input", { type: "color", value: color, "aria-label": "Color", oninput: (e) => set({ color: e.target.value }) });
    const swatch = el("label.swatch", [picker]);
    const dots = STARTERS.map((c) => el("button.dot", { type: "button", style: { background: c }, "aria-label": `Use ${c}`, onclick: () => set({ color: c }) }));
    const chips = STYLES.map(([value, label]) => el("button.chip", { type: "button", onclick: () => set({ style: value }) }, label));
    const shuffle = el("button.shuffle", { type: "button", onclick: () => set({ seed: randomSeed() }) }, "Shuffle");
    host.replaceChildren(el("div.r-marble.edit", [
      view,
      el("div.controls", [
        el("div", [el("p.kind", start ? "Marble" : "New marble"), name, about]),
        el("div.colors", [swatch, ...dots]),
        el("div.chips", { role: "group", "aria-label": "Style" }, chips),
        shuffle,
      ]),
    ]));
    const spec = () => ({ color, seed, ...(style && { style }), v: MARBLE_VERSION });
    const draw = () => {
      const s = spec();
      const { p: mp } = describe(s);
      name.textContent = marbleName(s);
      about.textContent = `${mp.swirls === 1 ? "One color" : "Two colors"}, ${mp.baseKind === "milk" ? "on milky glass" : mp.baseKind === "clear" ? "in clear glass" : "on a pale base"}. Seed ${seed}.`;
      swatch.style.background = color;
      picker.value = color;
      dots.forEach((d, i) => d.setAttribute("aria-pressed", String(STARTERS[i] === color)));
      chips.forEach((c, i) => c.setAttribute("aria-pressed", String(STYLES[i][0] === style)));
      scene?.dispose();
      scene = mountMarbles(view, [s], { drag: true, transparent: true, floor: floorOf(p), margin: 0.84 });
      port.post({ draft: { body: JSON.stringify(s), title: marbleName(s) } });
    };
    const set = (next) => {
      if (p.readonly) return;
      if ("color" in next) color = next.color;
      if ("seed" in next) seed = next.seed;
      if ("style" in next) style = next.style;
      draw();
    };
    draw();
    port.post({ rendered: true });
  };

  const draw = (p) => {
    scene?.dispose();
    scene = null;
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
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      host.replaceChildren();
    },
  };
}
