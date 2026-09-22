// Small HTML helpers for the recipe and product resolvers: JSON-LD blocks,
// meta tags, and the canonical link, without a DOM.

export function jsonLdBlocks(html: string): unknown[] {
  const out: unknown[] = [];
  const re = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const text = m[1]!.trim().replace(/<!--[\s\S]*?-->/g, "");
    try {
      out.push(JSON.parse(text));
    } catch {
      /* skip malformed blocks */
    }
  }
  return out;
}

/** Flattens @graph and arrays and returns every node with a matching @type. */
export function findLdType(blocks: unknown[], type: string): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const n = node as Record<string, unknown>;
    const t = n["@type"];
    if (t === type || (Array.isArray(t) && t.includes(type))) found.push(n);
    if (Array.isArray(n["@graph"])) visit(n["@graph"]);
  };
  visit(blocks);
  return found;
}

export function metaTags(html: string): Map<string, string> {
  const out = new Map<string, string>();
  const re = /<meta\s+([^>]+?)\s*\/?>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const attrs = m[1]!;
    const name = /(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1]?.toLowerCase();
    const content = /content\s*=\s*["']([^"']*)["']/i.exec(attrs)?.[1];
    if (name && content !== undefined && !out.has(name)) out.set(name, decodeEntities(content));
  }
  return out;
}

export function canonicalLink(html: string): string | null {
  const m = /<link\s+[^>]*rel\s*=\s*["']canonical["'][^>]*href\s*=\s*["']([^"']+)["']/i.exec(html) ?? /<link\s+[^>]*href\s*=\s*["']([^"']+)["'][^>]*rel\s*=\s*["']canonical["']/i.exec(html);
  return m ? m[1]! : null;
}

export function titleTag(html: string): string | null {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return m ? decodeEntities(m[1]!.trim()).replace(/\s+/g, " ") : null;
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ");
}

export function stripTags(s: string): string {
  return decodeEntities(String(s).replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
}
