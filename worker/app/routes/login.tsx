import { createFileRoute } from "@tanstack/react-router";
import { Wordmark } from "../components/Wordmark";
import { useAction } from "../lib/action";
import { titleHead } from "../lib/meta";
import { Link } from "../lib/nav";
import { getLoginPage, login } from "../server/auth";

export const Route = createFileRoute("/login")({
  validateSearch: (s: Record<string, unknown>) => ({ next: typeof s.next === "string" && s.next.startsWith("/") ? s.next : undefined }),
  loaderDeps: ({ search }) => ({ next: search.next ?? "/" }),
  loader: ({ deps }) => getLoginPage({ data: { next: deps.next } }),
  head: () => titleHead("Sign in · Menagerie"),
  component: Login,
});

function Login() {
  const data = Route.useLoaderData();
  const { next } = data;
  // Signing in changes everything the pages know about the viewer.
  const act = useAction(login, { scope: "all" });
  return (
    <main className="page">
      <div className="flex w-full max-w-sm flex-col gap-5 pt-8">
        <Link to="/" aria-label="Menagerie"><Wordmark size={34} /></Link>
        <p className="body-large">Collect anything. Curate together, with your friends and agents.</p>
        <div className="flex flex-col gap-2">
          {data.google && <a className="btn btn-outlined" href={`/api/auth/google?next=${encodeURIComponent(next)}`}>Continue with Google</a>}
          {data.apple && <a className="btn btn-outlined" href={`/api/auth/apple?next=${encodeURIComponent(next)}`}>Continue with Apple</a>}
          {!data.google && !data.apple && !data.email && !data.dev && <p className="body-medium muted">No sign-in provider is configured on this server.</p>}
        </div>
        {data.email && (
          <act.Form className="flex flex-col gap-2">
            <input type="hidden" name="intent" value="email" />
            <input type="hidden" name="next" value={next} />
            <label className="field-label" htmlFor="email">Email a sign-in link</label>
            <input id="email" className="field" name="email" type="email" required autoComplete="email" />
            <button className="btn btn-filled" type="submit" disabled={act.busy}>Send link</button>
            {act.data?.sent && <p className="body-medium muted">If that address can receive mail, a link is on its way. It works once, for fifteen minutes.</p>}
          </act.Form>
        )}
        {data.dev && (
          <act.Form className="flex flex-col gap-2">
            <input type="hidden" name="intent" value="dev" />
            <input type="hidden" name="next" value={next} />
            <label className="field-label" htmlFor="handle">Development sign-in (localhost only)</label>
            <input id="handle" className="field" name="handle" required pattern="[a-z0-9][a-z0-9\-]{1,30}[a-z0-9]" placeholder="handle" />
            <button className="btn btn-tonal" type="submit" disabled={act.busy}>Sign in as this handle</button>
          </act.Form>
        )}
        {act.error && <p className="body-medium text-error">{act.error}</p>}
        <p className="body-small muted">No passwords. Signing in creates an account if you do not have one. By signing in you agree to the <Link to="/terms" className="link">terms</Link>; the <Link to="/privacy" className="link">privacy page</Link> says what is stored.</p>
      </div>
    </main>
  );
}
