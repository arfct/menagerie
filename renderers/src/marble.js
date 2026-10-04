// Marble renderer for application/vnd.menagerie.marble+json (plans/12): the
// record is a color and a seed, and the marble is drawn from it live, the
// same generator and shader the product uses, bundled by build.mjs with
// three.js into /r/marble.js. Drag to turn it.
import { marbleName, marbleParams, parseMarble } from "../../worker/app/lib/marble/params.ts";
import { mountMarbles } from "../../worker/app/lib/marble/scene.ts";

const el = window.el;
let spec = null;
try {
  const r = parseMarble(JSON.parse(window.params.body || ""));
  if ("spec" in r) spec = r.spec;
} catch {
  spec = null;
}

const theme = document.documentElement.dataset.theme;
const dark = theme ? theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
document.body.style.margin = "0";

if (!spec) {
  document.body.replaceChildren(el("p.render-error", "This marble's record could not be read."));
} else {
  const p = marbleParams(spec);
  const glass = p.baseKind === "milk" ? "milky glass" : p.baseKind === "clear" ? "clear glass" : "a pale base";
  const style = { swirl: "Swirl", catseye: "Cat's eye", ribbon: "Ribbon core" }[p.style];
  const stage = el("div", { style: "position:fixed;inset:0;bottom:40px" });
  const caption = el(
    "p",
    { style: `position:fixed;left:0;right:0;bottom:12px;margin:0;text-align:center;font:13px system-ui,sans-serif;color:${dark ? "#a8a29e" : "#57534e"}` },
    `${style}, ${p.swirls === 1 ? "one color" : "two colors"} in ${glass} · seed ${spec.seed}`,
  );
  document.body.replaceChildren(stage, caption);
  mountMarbles(stage, [spec], { drag: true, transparent: true, floor: dark ? 0x1c1917 : 0xeceee4, margin: 0.72 });
  if (!window.params.title) document.title = marbleName(spec);
}
