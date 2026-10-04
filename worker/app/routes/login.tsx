import { Form, Link, redirect } from "react-router";
import type { Route } from "./+types/login";
import { apiCall, envOf } from "../lib/api.server";
import { Wordmark } from "../components/Wordmark";

export function meta() {
  return [{ title: "Sign in · Menagerie" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = await apiCall(context, request, "/me");
  if (me.ok) throw redirect("/");
  const env = envOf(context);
  const next = new URL(request.url).searchParams.get("next") ?? "/";
  return { next, google: Boolean(env.GOOGLE_CLIENT_ID), apple: Boolean(env.APPLE_CLIENT_ID), email: Boolean(env.RESEND_API_KEY), dev: env.DEV_LOGIN === "1" };
}

export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const intent = form.get("intent");
  const next = String(form.get("next") ?? "/");
  if (intent === "email") {
    const res = await apiCall(context, request, "/auth/email", { method: "POST", json: { email: form.get("email"), next } });
    return { sent: res.status === 202, error: res.ok ? null : (res.data as { message?: string })?.message ?? "Could not send the link" };
  }
  if (intent === "dev") {
    const res = await apiCall(context, request, "/auth/dev", { method: "POST", json: { handle: form.get("handle"), next } });
    if (res.status === 302) {
      const out = redirect(res.headers.get("location") ?? next);
      for (const c of res.headers.getSetCookie()) out.headers.append("set-cookie", c);
      throw out;
    }
    return { sent: false, error: (res.data as { message?: string })?.message ?? "Dev sign-in is off" };
  }
  return { sent: false, error: "Unknown action" };
}

export default function Login({ loaderData, actionData }: Route.ComponentProps) {
  const { next } = loaderData;
  return (
    <main className="page">
      <div className="flex w-full max-w-sm flex-col gap-5 pt-8">
        <Link to="/" aria-label="Menagerie"><Wordmark size={34} /></Link>
        <p className="body-large">Collect anything. Curate together, with your friends and agents.</p>
        <div className="flex flex-col gap-2">
          {loaderData.google && <a className="btn btn-outlined" href={`/api/auth/google?next=${encodeURIComponent(next)}`}>Continue with Google</a>}
          {loaderData.apple && <a className="btn btn-outlined" href={`/api/auth/apple?next=${encodeURIComponent(next)}`}>Continue with Apple</a>}
          {!loaderData.google && !loaderData.apple && !loaderData.email && !loaderData.dev && <p className="body-medium muted">No sign-in provider is configured on this server.</p>}
        </div>
        {loaderData.email && (
          <Form method="post" className="flex flex-col gap-2">
            <input type="hidden" name="intent" value="email" />
            <input type="hidden" name="next" value={next} />
            <label className="field-label" htmlFor="email">Email a sign-in link</label>
            <input id="email" className="field" name="email" type="email" required autoComplete="email" />
            <button className="btn btn-filled" type="submit">Send link</button>
            {actionData?.sent && <p className="body-medium muted">If that address can receive mail, a link is on its way. It works once, for fifteen minutes.</p>}
          </Form>
        )}
        {loaderData.dev && (
          <Form method="post" className="flex flex-col gap-2">
            <input type="hidden" name="intent" value="dev" />
            <input type="hidden" name="next" value={next} />
            <label className="field-label" htmlFor="handle">Development sign-in (localhost only)</label>
            <input id="handle" className="field" name="handle" required pattern="[a-z0-9][a-z0-9\-]{1,30}[a-z0-9]" placeholder="handle" />
            <button className="btn btn-tonal" type="submit">Sign in as this handle</button>
          </Form>
        )}
        {actionData?.error && <p className="body-medium text-error">{actionData.error}</p>}
        <p className="body-small muted">No passwords. Signing in creates an account if you do not have one. By signing in you agree to the <Link to="/terms" className="link">terms</Link>; the <Link to="/privacy" className="link">privacy page</Link> says what is stored.</p>
      </div>
    </main>
  );
}
