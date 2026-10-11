import { CONTEXT_URL, ARTIFACT, allTerms, artifactTerms, classChain, context, membersOf, propertiesOf, term, type Term } from "@menagerie/spec/vocab";
import overlay from "@menagerie/spec/vocab/types.json";
import { entries } from "@menagerie/spec/catalog";
import { typeSchema } from "@menagerie/spec/catalog/schema";

// types.artifact.com (plans/43, step 4): Artifact's vocabulary served the way
// schema.org serves its own. An index of terms, a page per term at
// /<Term> (HTML, or JSON-LD by Accept or a .jsonld suffix), each shaped
// class's JSON Schema at /<Term>.schema.json, the whole vocabulary at
// /types.jsonld, and the context bodies name at /context.jsonld. Public,
// read-only, cacheable, CORS open. Plain http answers with a redirect to
// https, since the zone does not force it.

export const TYPES_HOSTS = new Set(["types.artifact.com"]);

const JSON_LD = "application/ld+json";
const CACHE = "public, max-age=3600, stale-while-revalidate=86400";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, HEAD, OPTIONS", "access-control-allow-headers": "accept" };

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

/** A term's link: our terms by path on this host, schema.org's to schema.org. */
function link(id: string): string {
  const t = term(id);
  if (!t) return esc(id);
  const href = t.source === "artifact" ? `/${t.name}` : t.url;
  return `<a href="${esc(href)}">${esc(t.name)}</a>`;
}

/** Comments use schema.org's [[Term]] links and a little HTML; we show them as text with term names linked. */
function prose(s: string): string {
  return esc(s.replace(/<[^>]+>/g, "")).replace(/\[\[([A-Za-z]+)\]\]/g, (_, n) => link(n));
}

function page(title: string, body: string, alternate?: string): Response {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Artifact types</title>
${alternate ? `<link rel="alternate" type="application/ld+json" href="${esc(alternate)}">` : ""}
<style>
:root{color-scheme:light dark;--fg:#1d1d1b;--muted:#6b6b66;--line:#e4e2db;--bg:#fbfaf6;--accent:#1f5a3f}
@media (prefers-color-scheme:dark){:root{--fg:#eceae3;--muted:#a3a19a;--line:#33332f;--bg:#161614;--accent:#7fc8a0}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 ui-sans-serif,system-ui,-apple-system,sans-serif}
main{max-width:52rem;margin:0 auto;padding:2.5rem 1.25rem 4rem}
a{color:var(--accent)}h1{font-size:2rem;margin:.2rem 0 .4rem}h2{font-size:1.05rem;margin:2rem 0 .5rem}
.crumbs,.muted{color:var(--muted)}.crumbs{font-size:.9rem}
table{border-collapse:collapse;width:100%;font-size:.95rem}th,td{text-align:left;vertical-align:top;padding:.45rem .6rem .45rem 0;border-top:1px solid var(--line)}th{font-weight:600;color:var(--muted)}
code,pre{font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}pre{background:color-mix(in srgb,var(--line) 45%,transparent);padding:.9rem 1rem;border-radius:8px;overflow:auto}
ul{padding-left:1.2rem}
</style></head><body><main>${body}</main></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": CACHE, "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin" } });
}

function ld(value: unknown): Response {
  return new Response(JSON.stringify(value, null, 2), { headers: { "content-type": `${JSON_LD}; charset=utf-8`, "cache-control": CACHE, ...CORS } });
}

function json(value: unknown, type = "application/json"): Response {
  return new Response(JSON.stringify(value, null, 2), { headers: { "content-type": `${type}; charset=utf-8`, "cache-control": CACHE, ...CORS } });
}

/** The overlay's own nodes for a term: its definition, and anything it says about it. */
function nodesFor(id: string): Record<string, unknown>[] {
  return (overlay["@graph"] as Record<string, unknown>[]).filter((n) => n["@id"] === id);
}

function wantsLd(request: Request): boolean {
  const accept = request.headers.get("accept") ?? "";
  return /application\/ld\+json/i.test(accept) && !/text\/html/i.test(accept.split(",")[0] ?? "");
}

function indexPage(): Response {
  const terms = artifactTerms();
  const classes = terms.filter((t) => t.kind === "class" && !t.parents.includes("schema:Enumeration") && !membersOf(t.id).length);
  const enums = terms.filter((t) => t.kind === "class" && membersOf(t.id).length);
  const props = terms.filter((t) => t.kind === "property");
  const placed = allTerms().filter((t) => t.kind === "class" && (t.mediaTypes.length || t.formerMediaTypes.length));
  const row = (t: Term) => `<tr><td>${link(t.id)}</td><td>${prose(t.comment)}</td></tr>`;
  return page(
    "Artifact types",
    `<p class="crumbs">types.artifact.com</p>
<h1>Artifact types</h1>
<p>An overlay on <a href="https://schema.org">schema.org</a>: the classes, properties, and enumerations for things schema.org does not describe, in schema.org's own structure, and the media types each class is stored as. Every term extends a schema.org term, so a reader that knows only schema.org reads each thing as its schema.org ancestor. Shared by Menagerie and itty-bitty.</p>
<p>Name the context in a body: <code>"@context": "${esc(CONTEXT_URL)}"</code>. The whole vocabulary: <a href="/types.jsonld">types.jsonld</a>.</p>
<h2>Classes</h2><table>${classes.map(row).join("")}</table>
<h2>Enumerations</h2><table>${enums.map((t) => `<tr><td>${link(t.id)}</td><td>${membersOf(t.id).map((m) => esc(m.name)).join(", ")}</td></tr>`).join("")}</table>
<h2>Properties</h2><table>${props.map(row).join("")}</table>
<h2>Media types</h2><p class="muted">A type is found by its class or by a media type it is stored as. A former media type is read, never written.</p>
<table><tr><th>Class</th><th>Media types</th></tr>${placed.map((t) => `<tr><td>${link(t.id)}</td><td>${[...t.mediaTypes.map((m) => `<code>${esc(m)}</code>`), ...t.formerMediaTypes.map((m) => `<code>${esc(m)}</code> <span class="muted">(former)</span>`)].join(", ")}</td></tr>`).join("")}</table>`,
    "/types.jsonld",
  );
}

function termPage(t: Term): Response {
  const chain = t.kind === "class" ? classChain(t.id) : [];
  const crumbs = chain.length ? chain.slice().reverse().map(link).join(" › ") : t.kind === "property" ? "Property" : `Member of ${t.memberOf.map(link).join(", ")}`;
  let body = `<p class="crumbs"><a href="/">types.artifact.com</a> · ${crumbs}</p><h1>${esc(t.name)}</h1><p>${prose(t.comment)}</p>`;
  if (t.kind === "class") {
    const members = membersOf(t.id);
    if (members.length) {
      body += `<h2>Members</h2><table>${members.map((m) => `<tr><td>${link(m.id)}</td><td>${prose(m.comment)}</td></tr>`).join("")}</table>`;
    } else {
      const schema = typeSchema(t.name, { drawable: () => false });
      const shaped = schema?.shaped ? schema.properties : null;
      const listed = shaped ?? propertiesOf(t.id).filter((p) => p.source === "artifact").map((p) => ({ name: p.name, comment: p.comment, range: p.range.map((r) => r.replace(/^[a-z]+:/, "")), required: false, members: [] as string[] }));
      if (listed.length) {
        body += `<h2>Properties</h2><table><tr><th>Property</th><th>Expected</th><th>Description</th></tr>${listed
          .map((p) => `<tr><td>${link(p.name)}${p.required ? " <span class=\"muted\">required</span>" : ""}</td><td>${p.range.map((r) => link(r)).join(" or ")}</td><td>${prose(p.comment)}${p.members.length ? ` <span class="muted">One of ${p.members.map(esc).join(", ")}.</span>` : ""}</td></tr>`)
          .join("")}</table>`;
        if (t.source === "artifact") body += `<p class="muted">Every property of ${chain.slice(1).map(link).join(", ")} applies too.</p>`;
      }
      if (t.mediaTypes.length || t.formerMediaTypes.length) {
        body += `<h2>Media types</h2><p>${[...t.mediaTypes.map((m) => `<code>${esc(m)}</code>`), ...t.formerMediaTypes.map((m) => `<code>${esc(m)}</code> <span class="muted">(former; read, not written)</span>`)].join(", ")}</p>`;
      }
      const example = entries[t.name]?.example;
      if (example) body += `<h2>Example</h2><pre>${esc(JSON.stringify(example, null, 2))}</pre>`;
      if (schema?.shaped) body += `<p>JSON Schema: <a href="/${esc(t.name)}.schema.json">${esc(t.name)}.schema.json</a></p>`;
    }
  } else if (t.kind === "property") {
    body += `<table><tr><th>Used on</th><td>${t.domain.map(link).join(", ")}</td></tr><tr><th>Values</th><td>${t.range.map(link).join(" or ")}${t.ordered ? " <span class=\"muted\">(an ordered list)</span>" : ""}</td></tr></table>`;
  }
  body += `<p class="muted">As JSON-LD: <a href="/${esc(t.name)}.jsonld">${esc(t.name)}.jsonld</a></p>`;
  return page(t.name, body, `/${t.name}.jsonld`);
}

function termLd(t: Term): Response {
  return ld({ "@context": (overlay as { "@context": unknown })["@context"], "@graph": nodesFor(t.id) });
}

/**
 * Answers a request to types.artifact.com. Paths are case-sensitive, as
 * schema.org's are; a term is found only among Artifact's own, so a
 * schema.org name 404s with a pointer to schema.org.
 */
export function typesSite(request: Request): Response {
  const url = new URL(request.url);
  if (url.protocol === "http:") {
    url.protocol = "https:";
    return Response.redirect(url.toString(), 301);
  }
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD, OPTIONS" } });
  const path = decodeURIComponent(url.pathname);
  if (path === "/" || path === "") return wantsLd(request) ? ld(overlay) : indexPage();
  if (path === "/context.jsonld" || path === "/context.json") return ld(context());
  if (path === "/types.jsonld" || path === "/types.json") return ld(overlay);
  if (path === "/robots.txt") return new Response("User-agent: *\nAllow: /\n", { headers: { "content-type": "text/plain", "cache-control": CACHE } });
  const m = /^\/([A-Za-z][A-Za-z0-9]*)(\.jsonld|\.json|\.schema\.json)?$/.exec(path);
  const t = m ? term(`artifact:${m[1]}`) : null;
  if (!m || !t || t.source !== "artifact") {
    const schemaOrg = m ? term(`schema:${m[1]}`) : null;
    const hint = schemaOrg ? ` ${m![1]} is schema.org's: ${schemaOrg.url}` : "";
    return new Response(`Not an Artifact type.${hint}\nThe vocabulary: ${ARTIFACT}\n`, { status: 404, headers: { "content-type": "text/plain; charset=utf-8", ...CORS } });
  }
  if (m[2] === ".schema.json") {
    const schema = t.kind === "class" ? typeSchema(t.name, { drawable: () => false })?.json_schema : null;
    return schema ? json(schema, "application/schema+json") : new Response("No JSON Schema: this term is not a shaped class.\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", ...CORS } });
  }
  if (m[2] === ".jsonld" || m[2] === ".json" || wantsLd(request)) return termLd(t);
  return termPage(t);
}
