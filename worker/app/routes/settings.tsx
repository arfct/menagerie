import { useState, useSyncExternalStore } from "react";
import { Form, redirect, useFetcher } from "react-router";
import type { Route } from "./+types/settings";
import { AgentsPanel } from "../components/AgentsPanel";
import { Icon } from "../components/Icon";
import { apiCall, envOf } from "../lib/api.server";
import { timeAgo } from "../lib/format";
import { applyTheme, readTheme, serverTheme, subscribeTheme, type Theme } from "../lib/theme";
import type { Person, Token } from "../lib/types";

// Settings (plans/09): Account, Appearance, Connected, Delete account.

export function meta() {
  return [{ title: "Settings · Menagerie" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = await apiCall<Person>(context, request, "/me");
  if (!me.ok) throw redirect("/login?next=/settings");
  const tokens = await apiCall<{ items: Token[] }>(context, request, "/me/tokens");
  return { me: me.data, tokens: tokens.ok ? tokens.data.items : [], origin: envOf(context).PUBLIC_ORIGIN };
}

export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const intent = String(form.get("intent"));
  if (intent === "profile") {
    const res = await apiCall<Person>(context, request, "/me", {
      method: "PATCH",
      json: { handle: String(form.get("handle") ?? "").trim(), display_name: String(form.get("display_name") ?? "").trim(), bio: String(form.get("bio") ?? "").trim() || null },
    });
    return res.ok ? { saved: true } : { error: (res.data as unknown as { message?: string })?.message ?? "Could not save" };
  }
  if (intent === "token") {
    const scopes = form.getAll("scopes").map(String);
    const res = await apiCall<Token & { secret: string }>(context, request, "/me/tokens", { method: "POST", json: { name: String(form.get("name") ?? "token").trim() || "token", scopes: scopes.length ? scopes : ["read"] } });
    return res.ok ? { secret: res.data.secret, name: res.data.name } : { error: (res.data as unknown as { message?: string })?.message ?? "Could not create the token" };
  }
  if (intent === "revoke") {
    const res = await apiCall(context, request, `/me/tokens/${encodeURIComponent(String(form.get("id")))}`, { method: "DELETE" });
    return res.ok ? { revoked: true } : { error: "Could not revoke" };
  }
  if (intent === "delete_account") return { error: "Account deletion arrives with the social step." };
  return { error: "Unknown action" };
}

function Appearance() {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, serverTheme);
  const pick = (t: Theme) => applyTheme(t);
  return (
    <div className="segmented" role="group" aria-label="Theme">
      <button type="button" aria-pressed={theme === "system"} onClick={() => pick("system")}><Icon name="auto" />System</button>
      <button type="button" aria-pressed={theme === "light"} onClick={() => pick("light")}><Icon name="sun" />Light</button>
      <button type="button" aria-pressed={theme === "dark"} onClick={() => pick("dark")}><Icon name="moon" />Dark</button>
    </div>
  );
}

export default function Settings({ loaderData, actionData }: Route.ComponentProps) {
  const { me, tokens, origin } = loaderData;
  const fetcher = useFetcher();
  const [showToken, setShowToken] = useState(true);
  const personal = tokens.filter((t) => t.client_id === "personal");
  const clients = new Map<string, Token[]>();
  for (const t of tokens.filter((t) => t.client_id !== "personal")) clients.set(t.client_id, [...(clients.get(t.client_id) ?? []), t]);
  const secret = actionData && "secret" in actionData ? actionData.secret : null;

  return (
    <main className="page max-w-2xl">
      <h1 className="sr-only">Settings</h1>

      <section className="mt-8">
        <h2 className="title-medium mb-3">Account</h2>
        <Form method="post" className="flex flex-col gap-4">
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
          <div className="flex items-center gap-3">
            <button className="btn btn-filled" type="submit">Save</button>
            {actionData && "saved" in actionData && <span className="body-medium muted">Saved.</span>}
          </div>
        </Form>
      </section>

      <section className="mt-8">
        <h2 className="title-medium mb-3">Appearance</h2>
        <Appearance />
      </section>

      <section className="mt-8">
        <h2 className="title-medium mb-1">Agents</h2>
        <p className="body-medium muted mb-3">Connect an assistant and it acts as you, within the scopes you choose. Every change it makes is labeled with its name.</p>
        <AgentsPanel origin={origin} />
      </section>

      <section className="mt-8">
        <h2 className="title-medium mb-1">Connected</h2>
        <p className="body-medium muted mb-3">Hosts that signed in over OAuth appear here with their scopes; personal tokens are for hosts without MCP.</p>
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
        <Form method="post" className="flex flex-col gap-3">
          <input type="hidden" name="intent" value="token" />
          <div>
            <label className="field-label" htmlFor="name">New personal token</label>
            <input id="name" className="field" name="name" placeholder="What will use it, such as Claude Code" required maxLength={80} />
          </div>
          <fieldset className="flex flex-col gap-1 body-medium">
            <legend className="field-label">Scopes</legend>
            <label className="flex items-center gap-2"><input type="checkbox" name="scopes" value="read" defaultChecked /> read: see what you can see</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="scopes" value="write:collections" defaultChecked /> write:collections: collections, notes, statuses, rankings</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="scopes" value="write:social" /> write:social: follow, friend, group, comment</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="scopes" value="share" /> share: change who can see a collection (asks each time)</label>
          </fieldset>
          <button className="btn btn-tonal self-start" type="submit">Create token</button>
        </Form>
        <ul className="mt-4 flex flex-col">
          {personal.map((t) => (
            <li key={t.id} className="row-item !px-2">
              <span className="min-w-0 grow body-medium">{t.name} <span className="muted">· {t.scopes.join(" ")} · created {timeAgo(t.created_at)}{t.last_used_at ? ` · used ${timeAgo(t.last_used_at)}` : ""}</span></span>
              <fetcher.Form method="post"><input type="hidden" name="intent" value="revoke" /><input type="hidden" name="id" value={t.id} /><button className="btn btn-text btn-error btn-sm" type="submit">Revoke</button></fetcher.Form>
            </li>
          ))}
          {[...clients.entries()].map(([id, ts]) => (
            <li key={id} className="row-item !px-2">
              <span className="min-w-0 grow body-medium">{ts[0]!.client_name} <span className="muted">· {[...new Set(ts.flatMap((t) => t.scopes))].join(" ")} · {ts.length} token{ts.length === 1 ? "" : "s"}</span></span>
              <fetcher.Form method="post"><input type="hidden" name="intent" value="revoke" /><input type="hidden" name="id" value={id} /><button className="btn btn-text btn-error btn-sm" type="submit">Revoke</button></fetcher.Form>
            </li>
          ))}
        </ul>
        {actionData && "error" in actionData && actionData.error && <p className="body-medium text-error mt-2">{actionData.error}</p>}
      </section>

      <section className="mt-8">
        <h2 className="title-medium mb-1">Export everything</h2>
        <p className="body-medium muted">Each collection exports from its own menu. One export of everything arrives with the launch step.</p>
      </section>

      <section className="mt-8">
        <h2 className="title-medium mb-1">Terms and privacy</h2>
        <p className="body-medium muted"><a className="link" href="/terms">Terms of service</a> · <a className="link" href="/privacy">Privacy</a> · <a className="link" href="/support">Support</a></p>
      </section>

      <section className="mt-8">
        <h2 className="title-medium mb-1 text-error">Delete account</h2>
        <p className="body-medium muted">Deleting your account removes your collections and notes and anonymizes your comments on others' collections. It arrives with the social step.</p>
      </section>
    </main>
  );
}
