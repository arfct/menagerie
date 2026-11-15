// Email sign-in as a plain form post (plans/19, plans/23): the login page's
// form posts to /login, which works before JavaScript loads and without it.
// With JavaScript the page submits through its server function instead and
// never reaches this. The answer is a 303 back to the login page that says
// what happened, or the dev sign-in's own redirect with its cookie.

type ApiFetch = (request: Request) => Promise<Response>;

const MESSAGES: Record<string, string> = {
  rate_limited: "Too many links asked for this address in the last hour; try again later.",
  unavailable: "Email sign-in is not configured on this server.",
  invalid: "That doesn't look like an email address.",
};

/** Is this a form submission (rather than a server function's call or a JSON request)? */
export function isLoginFormPost(request: Request, pathname: string): boolean {
  if (request.method !== "POST" || pathname !== "/login") return false;
  const type = request.headers.get("content-type") ?? "";
  return type.startsWith("application/x-www-form-urlencoded") || type.startsWith("multipart/form-data");
}

export async function loginFormPost(request: Request, publicOrigin: string, apiFetch: ApiFetch): Promise<Response> {
  const url = new URL(request.url);
  // A form on another site may not post here; a browser always sends Origin on a cross-site POST.
  const origin = request.headers.get("origin");
  if (origin && origin !== url.origin && origin !== publicOrigin) return new Response("Forbidden", { status: 403 });
  const form = await request.formData();
  const field = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : "");
  const next = field("next").startsWith("/") && !field("next").startsWith("//") ? field("next") : "/";
  const back = (params: Record<string, string>) => {
    const q = new URLSearchParams({ ...(next !== "/" ? { next } : {}), ...params });
    return new Response(null, { status: 303, headers: { location: `/login?${q}` } });
  };
  const forward = (path: string, json: unknown) => {
    const headers = new Headers({ "content-type": "application/json" });
    for (const h of ["cf-connecting-ip", "user-agent"]) if (request.headers.has(h)) headers.set(h, request.headers.get(h)!);
    return apiFetch(new Request(new URL(path, url), { method: "POST", headers, body: JSON.stringify(json) }));
  };

  const intent = field("intent");
  if (intent === "email") {
    const res = await forward("/api/auth/email", { email: field("email").trim(), next });
    if (res.status === 202) return back({ sent: "1" });
    const code = ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "";
    return back({ error: MESSAGES[code] ?? "Could not send the link." });
  }
  if (intent === "dev") {
    const res = await forward("/api/auth/dev", { handle: field("handle"), next });
    if (res.status === 302) {
      const out = new Response(null, { status: 303, headers: { location: res.headers.get("location") ?? next } });
      for (const cookie of res.headers.getSetCookie()) out.headers.append("set-cookie", cookie);
      return out;
    }
    return back({ error: "Dev sign-in is off." });
  }
  return back({ error: "Unknown action." });
}
