import type { RouterContextProvider } from "react-router";
import { api } from "../../src/api";
import { cloudflareContext } from "./cloudflare.server";

// Loaders and actions call the API in process, forwarding the browser's
// cookie, so the UI is one more client of the same routes (plans/01).

export interface ApiResult<T> {
  status: number;
  ok: boolean;
  data: T;
  headers: Headers;
}

export async function apiCall<T = unknown>(context: Pick<RouterContextProvider, "get">, request: Request, path: string, init: RequestInit & { json?: unknown } = {}): Promise<ApiResult<T>> {
  const { env, ctx } = context.get(cloudflareContext);
  const headers = new Headers(init.headers ?? {});
  const cookie = request.headers.get("cookie");
  if (cookie) headers.set("cookie", cookie);
  const auth = request.headers.get("authorization");
  if (auth) headers.set("authorization", auth);
  headers.set("accept", "application/json");
  let body = init.body;
  if (init.json !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(init.json);
  }
  const res = await api.fetch(new Request(`http://internal/api${path}`, { ...init, headers, body }), env, ctx);
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, ok: res.ok, data: data as T, headers: res.headers };
}

export function envOf(context: Pick<RouterContextProvider, "get">) {
  return context.get(cloudflareContext).env;
}

/** Copies Set-Cookie headers from an API response onto a redirect. */
export function withCookies(res: Response, from: Headers): Response {
  const out = new Response(res.body, res);
  for (const c of from.getSetCookie()) out.headers.append("set-cookie", c);
  return out;
}
