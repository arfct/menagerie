import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useAction } from "../lib/action";
import { titleHead } from "../lib/meta";
import { Link } from "../lib/nav";
import { getLoginPage, login } from "../server/auth";

export const Route = createFileRoute("/login")({
  // sent and error come back from the form's plain post, made without JavaScript (src/auth/loginForm.ts).
  validateSearch: (s: Record<string, unknown>) => ({
    next: typeof s.next === "string" && s.next.startsWith("/") ? s.next : undefined,
    // A number, as the router reads ?sent=1 and writes it back unchanged.
    sent: s.sent === 1 || s.sent === "1" ? 1 : undefined,
    error: typeof s.error === "string" ? s.error.slice(0, 200) : undefined,
  }),
  loaderDeps: ({ search }) => ({ next: search.next ?? "/" }),
  loader: ({ deps }) => getLoginPage({ data: { next: deps.next } }),
  head: () => titleHead("Sign in · Menagerie"),
  component: Login,
});

function Login() {
  const data = Route.useLoaderData();
  const { next } = data;
  const search = Route.useSearch();
  // Signing in changes everything the pages know about the viewer.
  const [email, setEmail] = useState("");
  // The address a link went to; editing the field brings the button back.
  const [sentTo, setSentTo] = useState<string | null>(null);
  const act = useAction(login, { scope: "all", onDone: (r) => r?.sent && setSentTo(email) });
  const sentLine = <p className="body-medium muted">If that address can receive mail, a link is on its way. It works once, for fifteen minutes.</p>;
  const error = act.error ?? (act.data ? null : (search.error ?? null));
  const fine = (
    <p className="body-small muted">By signing in you agree to the <Link to="/terms" className="link">terms</Link>; the <Link to="/privacy" className="link">privacy page</Link> says what is stored.</p>
  );
  return (
    <main className="page">
      <div className="flex w-full max-w-sm flex-col gap-5 pt-8">
        <p className="body-large">Collect anything. Curate together, with your friends and agents.</p>
        <div className="flex flex-col gap-2">
          {data.google && <a className="btn btn-outlined" href={`/api/auth/google?next=${encodeURIComponent(next)}`}>Sign in with Google</a>}
          {data.apple && <a className="btn btn-outlined" href={`/api/auth/apple?next=${encodeURIComponent(next)}`}>Sign in with Apple</a>}
          {!data.google && !data.apple && !data.email && !data.dev && <p className="body-medium muted">No sign-in provider is configured on this server.</p>}
        </div>
        {data.email && (
          <act.Form className="flex flex-col gap-2">
            <input type="hidden" name="intent" value="email" />
            <input type="hidden" name="next" value={next} />
            <input id="email" className="field" name="email" type="email" aria-label="Sign in with Email" placeholder="Sign in with Email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            {/* The send button takes the fine print's place once an address is typed. */}
            {sentTo !== null && sentTo === email ? (
              sentLine
            ) : email.trim() ? (
              <button className="btn btn-filled" type="submit" disabled={act.busy}>Send sign-in link</button>
            ) : search.sent && !act.data ? (
              sentLine
            ) : (
              fine
            )}
            {/* Without JavaScript the field never reports what is typed, so the button is always there; the form posts to /login. */}
            <noscript>
              <button className="btn btn-filled w-full" type="submit">Send sign-in link</button>
            </noscript>
          </act.Form>
        )}
        {data.dev && (
          <act.Form className="flex flex-col gap-2">
            <input type="hidden" name="intent" value="dev" />
            <input type="hidden" name="next" value={next} />
            <input id="handle" className="field" name="handle" aria-label="Development sign-in, by handle (localhost only)" required pattern="[a-z0-9][a-z0-9\-]{1,30}[a-z0-9]" placeholder="Development sign-in: a handle (localhost only)" />
            <button className="btn btn-tonal" type="submit" disabled={act.busy}>Sign in as this handle</button>
          </act.Form>
        )}
        {error && <p className="body-medium text-error">{error}</p>}
        {!data.email && fine}
      </div>
    </main>
  );
}
