// Host rules for the app Worker (#226): it answers only on the zone's
// hosts, where the zone's rules apply, and tells browsers to stay on https.

/** Strict-Transport-Security for every https response: one year. Subdomains are left to the zone. */
export const HSTS = "max-age=31536000";

/** A workers.dev address of the app Worker, which sits outside the zone's rules. */
export function isWorkersDevHost(hostname: string): boolean {
  return hostname === "workers.dev" || hostname.endsWith(".workers.dev");
}

/** The answer on a workers.dev address: a plain 404 for every path. */
export function workersDevResponse(): Response {
  return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}

/** The response with HSTS added when the request came over https. */
export function withHsts(res: Response, url: URL): Response {
  if (url.protocol !== "https:" || res.status === 101) return res;
  const out = new Response(res.body, res);
  out.headers.set("Strict-Transport-Security", HSTS);
  return out;
}
