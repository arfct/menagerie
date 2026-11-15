import { setResponseHeader } from "@tanstack/react-start/server";
import { api } from "../../src/api";
import { worker } from "./cloudflare.server";

// Server functions call the API in process, forwarding the browser's
// cookie, so the UI is one more client of the same routes (plans/01). A
// cookie the API sets is passed on to the browser.

export interface ApiResult<T> {
  status: number;
  ok: boolean;
  data: T;
  headers: Headers;
}

export async function apiCall<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<ApiResult<T>> {
  const { env, ctx, request } = worker();
  const headers = new Headers(init.headers ?? {});
  const cookie = request.headers.get("cookie");
  if (cookie) headers.set("cookie", cookie);
  const auth = request.headers.get("authorization");
  if (auth) headers.set("authorization", auth);
  // The visitor's address, so a signed-out page render counts against the
  // same per-address limit as a direct call (plans/62, decision 5).
  const address = request.headers.get("cf-connecting-ip");
  if (address) headers.set("cf-connecting-ip", address);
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

/** The Worker's env, for vars such as the public origin. */
export function env() {
  return worker().env;
}

/** The address of the page or call being served. */
export function requestUrl(): URL {
  return new URL(worker().request.url);
}

/** Passes the API's Set-Cookie headers on to the browser, on a page or on a call. */
export function passCookies(from: Headers): void {
  const cookies = from.getSetCookie();
  if (cookies.length) setResponseHeader("set-cookie", cookies);
}

/** A failed call's message, for a form's error line. */
export function errorOf(res: { ok: boolean; data: unknown }, fallback: string): string | null {
  if (res.ok) return null;
  const d = res.data as { message?: string; error?: string } | null;
  return d?.message ?? d?.error ?? fallback;
}
