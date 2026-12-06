import { createFileRoute } from "@tanstack/react-router";
import { useState, useSyncExternalStore } from "react";
import { AgentsPanel } from "../components/AgentsPanel";
import { openFeedback } from "../components/Feedback";
import { Icon } from "../components/Icon";
import { useAction } from "../lib/action";
import { timeAgo } from "../lib/format";
import { titleHead } from "../lib/meta";
import { settingsQuery } from "../lib/queries";
import { useRoot } from "../lib/session";
import { applySurface, applyTheme, readSurface, readTheme, serverSurface, serverTheme, subscribeTheme, type Theme } from "../lib/theme";
import type { Token } from "../lib/types";
import { settingsWrite } from "../server/pages";

// Settings (plans/09): Account, Appearance, Connected, Delete account.

export const Route = createFileRoute("/settings")({
  loader: ({ context }) => context.queryClient.fetchQuery(settingsQuery),
  head: () => titleHead("Settings · Menagerie"),
  component: Settings,
});

function Appearance() {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, serverTheme);
  const surface = useSyncExternalStore(subscribeTheme, readSurface, serverSurface);
  const pick = (t: Theme) => applyTheme(t);
  return (
    <div className="flex flex-col gap-4">
      <div className="segmented" role="group" aria-label="Theme">
        <button type="button" aria-pressed={theme === "system"} onClick={() => pick("system")}><Icon name="auto" />System</button>
        <button type="button" aria-pressed={theme === "light"} onClick={() => pick("light")}><Icon name="sun" />Light</button>
        <button type="button" aria-pressed={theme === "dark"} onClick={() => pick("dark")}><Icon name="moon" />Dark</button>
      </div>
      <div>
        <p className="field-label">Background</p>
        <div className="segmented" role="group" aria-label="Background">
          <button type="button" aria-pressed={surface === "tinted"} onClick={() => applySurface("tinted")}>Tinted</button>
          <button type="button" aria-pressed={surface === "neutral"} onClick={() => applySurface("neutral")}>Neutral</button>
        </div>
        <p className="body-small muted mt-1">Neutral sets every page on plain #fafafa, or #111111 in dark, so colors read true.</p>
      </div>
    </div>
  );
}

const SIGN_IN_LABEL = { google: "Google", apple: "Apple", email: "Email link" } as const;

function Settings() {
  const { me, tokens, emails, shareEmails, origin } = Route.useLoaderData();
  const { feedback } = useRoot();
  const act = useAction(settingsWrite, { scope: "settings" });
  const [showToken, setShowToken] = useState(true);
  const personal = tokens.filter((t) => t.client_id === "personal");
  const clients = new Map<string, Token[]>();
  for (const t of tokens.filter((t) => t.client_id !== "personal")) clients.set(t.client_id, [...(clients.get(t.client_id) ?? []), t]);
  const secret = act.data?.secret ?? null;

  return (
    <main className="page max-w-2xl">
      <h1 className="sr-only">Settings</h1>

      <section className="mt-8">
        <h2 className="title-medium mb-3">Account</h2>
        <act.Form className="flex flex-col gap-4">
          <input type="hidden" name="intent" value="profile" />
          <div>
            <label className="field-label" htmlFor="handle">Handle</label>
            <input id="handle" className="field" name="handle" defaultValue={me.handle} pattern="[a-z0-9][a-z0-9\-]{1,30}[a-z0-9]" required />
            <p className="body-small muted mt-1">Your collections live at /@{me.handle}/… Old handles keep redirecting to you.</p>
          </div>
          <div>
            <label className="field-label" htmlFor="display_name">Name</label>
            <input id="display_name" className="field" name="display_name" defaultValue={me.display_name} maxLength={80} required />
          </div>
          <div>
            <label className="field-label" htmlFor="bio">Bio</label>
            <textarea id="bio" className="field" name="bio" defaultValue={me.bio ?? ""} rows={2} maxLength={500} />
          </div>
          <fieldset>
            <legend className="field-label">Who sees your marks</legend>
            <p className="body-small muted mb-2">What you've been to, read, want, own, and like, on everything.</p>
            <label className="flex items-center gap-2 body-medium"><input type="radio" name="marks_visibility" value="friends" defaultChecked={(me.marks_visibility ?? "friends") === "friends"} /> Your Friends</label>
            <label className="flex items-center gap-2 body-medium"><input type="radio" name="marks_visibility" value="me" defaultChecked={me.marks_visibility === "me"} /> Only you</label>
          </fieldset>
          <fieldset>
            <legend className="field-label">Who sees a new collection</legend>
            <p className="body-small muted mb-2">Where a new collection starts; you can change any collection's sharing after. Collections you have now don't change.</p>
            <label className="flex items-center gap-2 body-medium"><input type="radio" name="default_visibility" value="private" defaultChecked={(me.default_visibility ?? "private") === "private"} /> Only you</label>
            <label className="flex items-center gap-2 body-medium"><input type="radio" name="default_visibility" value="friends" defaultChecked={me.default_visibility === "friends"} /> Your Friends</label>
          </fieldset>
          <div>
            <input type="hidden" name="has_share_emails" value="1" />
            <label className="flex items-center gap-2 body-medium"><input type="checkbox" name="share_emails" defaultChecked={shareEmails} /> Email me when someone shares a collection with me</label>
            <p className="body-small muted mt-1">To every address on your account. Sign-in links come either way.</p>
          </div>
          <div className="flex items-center gap-3">
            <button className="btn btn-filled" type="submit" disabled={act.busy}>Save</button>
            {act.data?.saved && <span className="body-medium muted">Saved.</span>}
          </div>
        </act.Form>
      </section>

      <section className="mt-8">
        <h2 className="title-medium mb-1">Email addresses</h2>
        <p className="body-small muted mb-3">Each signs you in. One an accepted invite added can be removed; one that came with Google or Apple goes only with that sign-in. Only you see these.</p>
        {emails.length === 0 && <p className="body-medium muted">No email address on this account.</p>}
        <ul className="flex flex-col gap-2" aria-label="Email addresses">
          {emails.map((e) => (
            <li key={e.email} className="flex items-center gap-3">
              <span className="body-medium min-w-0 truncate">{e.email}</span>
              <span className="body-small muted">{e.sign_in.map((p) => SIGN_IN_LABEL[p]).join(", ")}</span>
              {e.removable && (
                <button type="button" className="btn btn-text btn-sm ml-auto" disabled={act.busy} aria-label={`Remove ${e.email}`} onClick={() => void act.submit({ intent: "remove_email", email: e.email })}>Remove</button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="title-medium mb-3">Appearance</h2>
        <Appearance />
      </section>

      <section className="mt-8">
        <h2 className="title-medium mb-1">Agents</h2>
        <AgentsPanel origin={origin} />
      </section>

      <section className="mt-8">
        <h2 className="title-medium mb-1">Connected</h2>
        {secret && showToken && (
          <div className="card card-outlined mb-3 flex flex-col gap-2 p-4">
            <p className="body-medium">Copy this token now; it is not shown again.</p>
            <input className="field" readOnly value={secret} onFocus={(e) => e.currentTarget.select()} />
            <div className="flex gap-2">
              <button className="btn btn-tonal btn-sm" type="button" onClick={() => navigator.clipboard.writeText(secret)}><Icon name="copy" />Copy</button>
              <button className="btn btn-text btn-sm" type="button" onClick={() => setShowToken(false)}>Done</button>
            </div>
          </div>
        )}
        <act.Form className="flex flex-col gap-3">
          <input type="hidden" name="intent" value="token" />
          <input id="name" className="field" name="name" aria-label="New personal token: what will use it" placeholder="New token: what will use it, such as Claude Code" required maxLength={80} />
          <fieldset className="flex flex-col gap-1 body-medium">
            <legend className="field-label">Scopes</legend>
            <label className="flex items-center gap-2"><input type="checkbox" name="scopes" value="read" defaultChecked /> read: see what you can see</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="scopes" value="write:collections" defaultChecked /> write:collections: collections, notes, statuses, rankings</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="scopes" value="write:social" /> write:social: follow, friend, group, comment</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="scopes" value="share" /> share: change who can see a collection</label>
          </fieldset>
          <button className="btn btn-tonal self-start" type="submit" disabled={act.busy}>Create token</button>
        </act.Form>
        <ul className="mt-4 flex flex-col">
          {personal.map((t) => (
            <li key={t.id} className="row-item !px-2">
              <span className="min-w-0 grow body-medium">{t.name} <span className="muted">· {t.scopes.join(" ")} · created {timeAgo(t.created_at)}{t.last_used_at ? ` · used ${timeAgo(t.last_used_at)}` : ""}</span></span>
              <button className="btn btn-text btn-error btn-sm" type="button" disabled={act.busy} onClick={() => act.submit({ intent: "revoke", id: t.id })}>Revoke</button>
            </li>
          ))}
          {[...clients.entries()].map(([id, ts]) => (
            <li key={id} className="row-item !px-2">
              <span className="min-w-0 grow body-medium">{ts[0]!.client_name} <span className="muted">· {[...new Set(ts.flatMap((t) => t.scopes))].join(" ")} · {ts.length} token{ts.length === 1 ? "" : "s"}</span></span>
              <button className="btn btn-text btn-error btn-sm" type="button" disabled={act.busy} onClick={() => act.submit({ intent: "revoke", id })}>Revoke</button>
            </li>
          ))}
        </ul>
        {act.error && <p className="body-medium text-error mt-2">{act.error}</p>}
      </section>

      <section className="mt-8">
        <h2 className="title-medium mb-1">Export everything</h2>
        <p className="body-medium muted">Each collection exports from its own menu.</p>
      </section>

      {feedback && (
        <section className="mt-8">
          <h2 className="title-medium mb-1">Feedback</h2>
          <p className="body-small muted mb-3">Option-Shift-F (Alt-Shift-F on Windows) opens it from any page, with a screenshot of that page.</p>
          <button className="btn btn-tonal" type="button" onClick={openFeedback}><Icon name="comment" />Send feedback</button>
        </section>
      )}

      <section className="mt-8">
        <h2 className="title-medium mb-1">Terms and privacy</h2>
        <p className="body-medium muted"><a className="link" href="/terms">Terms of service</a> · <a className="link" href="/privacy">Privacy</a> · <a className="link" href="/support">Support</a></p>
      </section>

      <section className="mt-8">
        <h2 className="title-medium mb-1 text-error">Delete account</h2>
        <p className="body-medium muted">Write to <a className="link" href="mailto:support@menagerie.fyi">support@menagerie.fyi</a> to delete your account. It removes your collections and notes and anonymizes your comments on others' collections.</p>
      </section>
    </main>
  );
}
