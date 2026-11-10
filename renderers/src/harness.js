// The harness every module renderer mounts through (plans/28). A module
// gives one drawing function per mode it answers; the harness owns what
// they all had to repeat: picking the mode, tearing the last drawing down
// before the next, saying `rendered` when a drawing is up, telling the host
// how tall the drawing is, and making a readonly port that can't write.
//
//   export default defineRenderer({
//     style: ["recipe", CSS],
//     one(host, p, port) { ...; return () => cleanup },
//     preview(host, p, port) { ... },
//     many(host, p, port) { ...; return { dispose, focus(id) {} } },
//     edit(host, p, port) { ... },
//   });
//
// A mode function draws into `host` and may return nothing, a function to
// call before the next drawing, or `{ dispose, focus, update }`. It may
// return a promise of any of those when the drawing is async (a WebGL
// still); the harness posts `rendered` when it settles. A handle with
// `update` keeps its drawing across later params in the same mode (the map
// swaps its data and style rather than rebuild); without one, the harness
// tears down and draws again. A mode the module lacks falls back to `one`,
// then to a line saying so.
//
// Lookup (plans/58): an editor asks for shared records by name with
// `port.post({ lookup: { class: "Person", q } })`, or `await
// port.lookup("Person", q)`, which posts the same and resolves with the
// results. The host answers with `update({ ...params, lookup: { q, results }
// })`; the harness hands that to the handle's `lookup(answer)` (or `update`)
// and never redraws for it, so an editor keeps what was typed.
import { ensureStyle } from "./el.js";

/** @param {import("./harness").Modes} modes */
export function defineRenderer(modes) {
  return function mount(host, params, port) {
    if (modes.style) ensureStyle(modes.style[0], modes.style[1]);
    let handle = null;
    let generation = 0;
    let observer = null;

    const dispose = () => {
      const h = handle;
      handle = null;
      if (typeof h === "function") h();
      else if (h && typeof h.dispose === "function") h.dispose();
    };

    // The host learns the drawing's height so a box can fit it (the frame
    // already forwarded this; the page did not). Only for `one` and `edit`:
    // a preview fills its tile and a many view fills its pane.
    const watch = (p) => {
      observer?.disconnect();
      observer = null;
      if (typeof ResizeObserver === "undefined" || (p.mode !== "one" && p.mode !== "edit") || p.frame) return;
      const el = host.firstElementChild;
      if (!el) return;
      let last = -1;
      const measure = () => {
        const h = Math.ceil(el.getBoundingClientRect().height);
        if (h !== last) { last = h; port.post({ resize: h }); }
      };
      measure();
      observer = new ResizeObserver(measure);
      observer.observe(el);
    };

    // Lookups waiting for the host's answer, by query; the latest wins.
    const waiting = new Map();
    const answer = (found) => {
      const resolve = waiting.get(found.q);
      waiting.delete(found.q);
      resolve?.(found.results ?? []);
      if (handle && typeof handle.lookup === "function") handle.lookup(found);
      else if (handle && typeof handle.update === "function") handle.update({ ...current, lookup: found });
    };
    const lookup = (cls, q) =>
      new Promise((resolve) => {
        waiting.get(q)?.([]);
        waiting.set(q, resolve);
        port.post({ lookup: { class: cls, q } });
      });

    let mode = null;
    let current = params;
    const draw = (p) => {
      // A lookup's answer for the drawing that asked: no redraw.
      if (p.lookup && p.mode === mode) {
        answer(p.lookup);
        return;
      }
      current = p;
      if (handle && typeof handle.update === "function" && p.mode === mode) {
        handle.update(p);
        return;
      }
      mode = p.mode;
      const gen = ++generation;
      dispose();
      const safePort = p.readonly ? { post: (m) => { if (!("draft" in m) && !("reorder" in m) && !("heart" in m)) port.post(m); }, lookup } : { post: (m) => port.post(m), lookup };
      const fn = modes[p.mode] ?? modes.one;
      const done = (h) => {
        if (gen !== generation) { if (typeof h === "function") h(); else h?.dispose?.(); return; }
        handle = h ?? null;
        watch(p);
        port.post({ rendered: true });
      };
      try {
        const r = fn ? fn(host, p, safePort) : (host.replaceChildren(document.createTextNode(`No ${p.mode} view for this.`)), null);
        if (r && typeof r.then === "function") r.then(done, (e) => { console.error(e); done(null); });
        else done(r);
      } catch (e) {
        console.error(e);
        done(null);
      }
    };

    draw(params);
    return {
      update: draw,
      unmount() {
        generation++;
        observer?.disconnect();
        dispose();
        host.replaceChildren();
      },
      focus(id) {
        handle?.focus?.(id);
      },
    };
  };
}
