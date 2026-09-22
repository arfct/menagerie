import type { Env } from "../../workers/env";

// OpenGraph images (decision, plans/07): a stored image when the record has
// one, otherwise a card composed here as SVG and rasterized by og-svg
// (https://github.com/arfct/og-svg) when OG_SVG_URL is set. Without it the
// SVG itself is served; most unfurlers want PNG, so the owner sets the URL.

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

/** A 1200×630 card: title, subtitle, up to five item lines, footer. Text only; fonts are og-svg's. */
export function cardSvg(input: CardInput): string {
  const title = wrap(input.title, 34, 2);
  const items = (input.lines ?? []).slice(0, 5).map((l) => wrap(l, 60, 1)[0] ?? "");
  const titleY = 150;
  const itemsY = titleY + title.length * 72 + (input.subtitle ? 60 : 24);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<rect width="1200" height="630" fill="#fafaf9"/>
<rect x="0" y="0" width="16" height="630" fill="#0f766e"/>
${title.map((t, i) => `<text x="80" y="${titleY + i * 72}" font-family="Manrope" font-size="60" font-weight="700" fill="#1c1917">${esc(t)}</text>`).join("\n")}
${input.subtitle ? `<text x="80" y="${titleY + title.length * 72 - 12}" font-family="Manrope" font-size="30" fill="#78716c">${esc(input.subtitle)}</text>` : ""}
${items.map((l, i) => `<text x="80" y="${itemsY + i * 48}" font-family="Manrope" font-size="32" fill="#1c1917">${esc(l)}</text>`).join("\n")}
<text x="80" y="580" font-family="Manrope" font-size="26" fill="#78716c">${esc(input.footer ?? "Collections")}</text>
</svg>`;
}

/** PNG through og-svg when configured; otherwise the SVG. */
export async function rasterize(env: Env, svg: string, fetcher: typeof fetch = fetch): Promise<{ body: BodyInit; contentType: string }> {
  if (env.OG_SVG_URL) {
    try {
      const res = await fetcher(`${env.OG_SVG_URL.replace(/\/$/, "")}/png`, { method: "POST", headers: { "content-type": "image/svg+xml" }, body: svg });
      if (res.ok) return { body: await res.arrayBuffer(), contentType: "image/png" };
    } catch {
      /* fall through to SVG */
    }
  }
  return { body: svg, contentType: "image/svg+xml; charset=utf-8" };
}
