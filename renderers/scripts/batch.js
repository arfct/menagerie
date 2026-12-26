// Batch mode, for an app only (src/README.md, Many previews from one page).
// The page loads once and draws the previews an app asks for, one after
// another, each in a new box, with no reload between them. A renderer that
// answers `image: true` gives its own PNG, which goes to the app as base64;
// any other drawing stays up for the app to take a snapshot of.
import { scriptFor } from "../src/registry.js";

/** Changes when an app has to speak differently to this page. */
const PROTOCOL = 1;

/** What the app asked for, or null when it isn't a drawing this page makes. */
function wanted(ask) {
  const { draw, size, params } = ask;
  if (typeof draw !== "string" || !draw || !(size >= 16 && size <= 1024)) return null;
  if (!params || typeof params.media_type !== "string" || typeof params.body !== "string") return null;
  return { id: draw, size, params };
}

async function base64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/**
 * @param {{ post(message: object): void, find(mediaType: string, subtype?: string): Promise<any>, dress(params: object): object }} host
 *   `post` reaches the app, `find` is the registry's lookup, and `dress` sets the theme on the root and gives the params a renderer reads.
 */
export function batchOf({ post, find, dress }) {
  let latest = 0;
  let clear = () => {};

  async function draw({ id, size, params }) {
    const turn = ++latest;
    const current = () => turn === latest;
    clear();
    clear = () => {};
    const entry = await find(params.media_type, params.subtype);
    // A frame-trusted type runs its own code, and everything here shares one page.
    if (!entry || entry.trust === "frame" || entry.source || !entry.modes.includes("preview")) throw new Error("not drawn here");
    const mod = await import(new URL(scriptFor(entry, "preview"), location.origin).href);
    if (!current()) return;

    const box = document.createElement("div");
    Object.assign(box.style, { position: "fixed", left: "0", top: "0", width: `${size}px`, height: `${size}px`, overflow: "hidden" });
    document.body.replaceChildren(box);
    let broken = false;
    // A picture that didn't load would be kept as it is, so the drawing fails instead.
    box.addEventListener("error", () => { broken = true; }, true);
    let image = null;
    let handle = null;
    clear = () => { handle?.unmount?.(); box.remove(); };
    await new Promise((resolve) => {
      const port = { post(message) { if (message?.image) image = message.image; if (message?.rendered) resolve(); } };
      handle = mod.default(box, dress({ ...params, mode: "preview", display: "inline", image: true, readonly: true }), port);
    });
    if (!current()) return;
    if (image) {
      const png = await base64(image);
      if (current()) post({ batch: { drawn: id, png } });
      return;
    }
    await Promise.all([...box.querySelectorAll("img")].map((img) => img.decode()));
    await document.fonts?.ready;
    await frame();
    await frame();
    if (broken || !box.firstElementChild?.childNodes.length) throw new Error("nothing drawn");
    if (current()) post({ batch: { drawn: id } });
  }

  return {
    receive(ask) {
      if (ask?.hello) return post({ batch: { ready: PROTOCOL } });
      const job = ask && wanted(ask);
      if (!job) return typeof ask?.draw === "string" ? post({ batch: { failed: ask.draw } }) : undefined;
      draw(job).catch((e) => {
        console.error(e);
        post({ batch: { failed: job.id } });
      });
    },
  };
}
