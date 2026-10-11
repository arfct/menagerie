import { timingSafeEqual } from "node:crypto";
import { fetchPage } from "../../src/fetch-page.mjs";

// POST /fetch {url, html?} with the shared token (plans/39): the page as
// Apple's link preview gets it, its metadata read, and its HTML when asked.
// Only callers holding FETCH_TOKEN may use it, so it is never an open proxy.

function authorized(req) {
  const token = process.env.FETCH_TOKEN;
  const given = req.headers.get("authorization") ?? "";
  if (!token) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(`Bearer ${token}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async (req) => {
  if (req.method !== "POST") return Response.json({ error: "method", message: "POST a JSON body: {url, html?}" }, { status: 405 });
  if (!authorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => null);
  const result = await fetchPage(body?.url, { includeHtml: body?.html === true });
  return Response.json(result, { status: result.error ? 422 : 200, headers: { "cache-control": "no-store" } });
};

export const config = { path: "/fetch" };
