
// OpenGraph images (decision, plans/07; plans/11): a stored image when the
// record has one, otherwise a card composed here as SVG in the site's own
// type and rasterized to PNG inside the Worker (./png.ts).

export interface CardInput {
  title: string;
  subtitle?: string | null;
  lines?: string[];
  footer?: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function wrap(text: string, max: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max && cur) {
      lines.push(cur);
      cur = w;
    } else cur = (cur + " " + w).trim();
    if (lines.length === maxLines) break;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) lines[maxLines - 1] = lines[maxLines - 1]!.replace(/\s*\S*$/, "") + "…";
  return lines;
}

const PAPER = "#eceee4";
const INK = "#23241f";
const GREEN = "#1f5a3f";
const MUTED = "#565a4f";

/**
 * A 1200×630 card on the paper: the name at the top, the subtitle as a green
 * label in small capitals, the title in the name's italic, then up to four
 * of the things in it, and the footer at the foot.
 */
export function cardSvg(input: CardInput): string {
  const title = wrap(input.title, 26, 2);
  const titleTop = 250;
  const lines = (input.lines ?? []).slice(0, 4).map((l) => wrap(l, 52, 1)[0] ?? "");
  const linesTop = titleTop + (title.length - 1) * 84 + 82;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="${PAPER}"/>
<text x="80" y="104" font-family="Libre Baskerville" font-style="italic" font-size="38" fill="${INK}">menagerie<tspan fill="${GREEN}">.</tspan></text>
${input.subtitle ? `<text x="82" y="${titleTop - 82}" font-family="Instrument Sans" font-weight="600" font-size="22" letter-spacing="2.4" fill="${GREEN}">${esc(input.subtitle.toUpperCase())}</text>` : ""}
${title.map((t, i) => `<text x="80" y="${titleTop + i * 84}" font-family="Libre Baskerville" font-style="italic" font-size="72" fill="${INK}">${esc(t)}</text>`).join("\n")}
${lines.map((l, i) => `<text x="82" y="${linesTop + i * 44}" font-family="Instrument Sans" font-size="30" fill="${INK}">${esc(l)}</text>`).join("\n")}
${input.footer ? `<text x="1120" y="566" text-anchor="end" font-family="Instrument Sans" font-size="24" fill="${MUTED}">${esc(input.footer)}</text>` : ""}
</svg>`;
}

/** The card as a PNG. */
export async function rasterize(svg: string): Promise<{ body: Uint8Array<ArrayBuffer>; contentType: string }> {
  // The renderer's WebAssembly and fonts weigh over three megabytes; they
  // load on the first card, not at startup, so every other request stays light.
  const { svgToPng } = await import("./png");
  return { body: new Uint8Array(await svgToPng(svg)), contentType: "image/png" };
}

/** A square cover image centered on the card's paper, for covers drawn with a clear background. */
export function coverSvg(png: ArrayBuffer): string {
  const b64 = btoa(String.fromCharCode(...new Uint8Array(png)));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="${PAPER}"/>
<image href="data:image/png;base64,${b64}" x="320" y="35" width="560" height="560"/>
</svg>`;
}
