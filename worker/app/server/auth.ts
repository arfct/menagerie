import { redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { apiCall, env, errorOf, passCookies } from "../lib/api.server";

// Sign-in and sign-out (plans/03). The API sets and clears the session
// cookie; these pass it on to the browser.

export const getLoginPage = createServerFn()
  .validator((d: { next: string }) => d)
  .handler(async ({ data }) => {
    const me = await apiCall("/me");
    if (me.ok) throw redirect({ href: "/" });
    const e = env();
    return { next: data.next || "/", google: Boolean(e.GOOGLE_CLIENT_ID), apple: Boolean(e.APPLE_CLIENT_ID), email: Boolean(e.RESEND_API_KEY), dev: e.DEV_LOGIN === "1" };
  });

export const login = createServerFn({ method: "POST" })
  .validator((form: FormData) => form)
  .handler(async ({ data: form }): Promise<{ sent: boolean; error: string | null }> => {
    const intent = form.get("intent");
    const next = String(form.get("next") ?? "/");
    if (intent === "email") {
      const res = await apiCall("/auth/email", { method: "POST", json: { email: form.get("email"), next } });
      return { sent: res.status === 202, error: res.ok ? null : (errorOf(res, "Could not send the link") ?? null) };
    }
    if (intent === "dev") {
      const res = await apiCall("/auth/dev", { method: "POST", json: { handle: form.get("handle"), next } });
      if (res.status === 302) {
        passCookies(res.headers);
        throw redirect({ href: res.headers.get("location") ?? next });
      }
      return { sent: false, error: errorOf(res, "Dev sign-in is off") ?? "Dev sign-in is off" };
    }
    return { sent: false, error: "Unknown action" };
  });

export const logout = createServerFn({ method: "POST" }).handler(async () => {
  const res = await apiCall("/auth/logout", { method: "POST" });
  passCookies(res.headers);
  return { ok: res.ok };
});
