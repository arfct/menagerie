import { useState } from "react";
import { Form, redirect, useFetcher } from "react-router";
import type { Route } from "./+types/settings";
import { apiCall } from "../lib/api.server";
import { timeAgo } from "../lib/format";
import type { Person, Token } from "../lib/types";

export function meta() {
  return [{ title: "Settings · Collections" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = await apiCall<Person>(context, request, "/me");
  if (!me.ok) throw redirect("/login?next=/settings");
  const tokens = await apiCall<{ items: Token[] }>(context, request, "/me/tokens");
  return { me: me.data, tokens: tokens.ok ? tokens.data.items : [] };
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
  if (intent === "delete_account") {
    return { error: "Account deletion arrives with the social step." };
  }
  return { error: "Unknown action" };
}

export default function Settings({ loaderData, actionData }: Route.ComponentProps) {
  const { me, tokens } = loaderData;
  const fetcher = useFetcher();
  const [showToken, setShowToken] = useState(true);
  const personal = tokens.filter((t) => t.client_id === "personal");
  const clients = new Map<string, Token[]>();
  for (const t of tokens.filter((t) => t.client_id !== "personal")) clients.set(t.client_id, [...(clients.get(t.client_id) ?? []), t]);
  const secret = actionData && "secret" in actionData ? actionData.secret : null;

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-8 px-4 py-6">
      <section>
        <h1 className="mb-3 text-xl font-semibold">Profile</h1>
        <Form method="post" className="card flex flex-col gap-3 p-4">
          <input type="hidden" name="intent" value="profile" />
          <label className="text-sm" htmlFor="handle">Handle</label>
          <input id="handle" className="input" name="handle" defaultValue={me.handle} pattern="[a-z0-9][a-z0-9\-]{1,30}[a-z0-9]" required />
          <p className="text-xs muted">Old handles keep redirecting to you.</p>
          <label className="text-sm" htmlFor="display_name">Name</label>
          <input id="display_name" className="input" name="display_name" defaultValue={me.display_name} maxLength={80} required />
          <label className="text-sm" htmlFor="bio">Bio</label>
          <textarea id="bio" className="input" name="bio" defaultValue={me.bio ?? ""} rows={2} maxLength={500} />
          <button className="btn btn-primary self-start" type="submit">Save</button>
          {actionData && "saved" in actionData && <p className="text-sm muted">Saved.</p>}
        </Form>
      </section>

      <section>
        <h2 className="mb-1 text-xl font-semibold">Agents and tokens</h2>
        <p className="mb-3 text-sm muted">An assistant connected with a token acts as you, within the scopes you choose. Every change it makes is labeled with its name.</p>
        {secret && showToken && (
          <div className="card mb-3 flex flex-col gap-2 p-3" style={{ borderColor: "var(--accent)" }}>
            <p className="text-sm">Copy this token now; it is not shown again.</p>
            <input className="input" readOnly value={secret} onFocus={(e) => e.currentTarget.select()} />
            <div className="flex gap-2">
              <button className="btn btn-sm" type="button" onClick={() => navigator.clipboard.writeText(secret)}>Copy</button>
              <button className="btn btn-sm" type="button" onClick={() => setShowToken(false)}>Done</button>
            </div>
          </div>
        )}
        <Form method="post" className="card flex flex-col gap-3 p-4">
          <input type="hidden" name="intent" value="token" />
          <label className="text-sm" htmlFor="name">New personal token</label>
          <input id="name" className="input" name="name" placeholder="What will use it, such as Claude Code" required maxLength={80} />
          <fieldset className="flex flex-wrap gap-3 text-sm">
            <legend className="mb-1 text-sm">Scopes</legend>
            <label className="flex items-center gap-1"><input type="checkbox" name="scopes" value="read" defaultChecked /> read: see what you can see</label>
            <label className="flex items-center gap-1"><input type="checkbox" name="scopes" value="write:collections" defaultChecked /> write:collections: lists, notes, statuses, rankings</label>
            <label className="flex items-center gap-1"><input type="checkbox" name="scopes" value="write:social" /> write:social: follow, friend, group, comment</label>
            <label className="flex items-center gap-1"><input type="checkbox" name="scopes" value="share" /> share: change who can see a list (asks each time)</label>
          </fieldset>
          <button className="btn self-start" type="submit">Create token</button>
        </Form>
        <h3 className="mb-2 mt-4 text-sm font-semibold">Personal tokens</h3>
        {personal.length === 0 ? <p className="text-sm muted">None.</p> : (
          <ul className="flex flex-col gap-2">
            {personal.map((t) => (
              <li key={t.id} className="card flex items-center justify-between gap-2 p-3 text-sm">
                <span>{t.name} <span className="muted">· {t.scopes.join(" ")} · created {timeAgo(t.created_at)}{t.last_used_at ? ` · used ${timeAgo(t.last_used_at)}` : ""}</span></span>
                <fetcher.Form method="post"><input type="hidden" name="intent" value="revoke" /><input type="hidden" name="id" value={t.id} /><button className="btn btn-sm btn-danger" type="submit">Revoke</button></fetcher.Form>
              </li>
            ))}
          </ul>
        )}
        <h3 className="mb-2 mt-4 text-sm font-semibold">Connected clients</h3>
        {clients.size === 0 ? <p className="text-sm muted">No assistants connected over OAuth yet.</p> : (
          <ul className="flex flex-col gap-2">
            {[...clients.entries()].map(([id, ts]) => (
              <li key={id} className="card flex items-center justify-between gap-2 p-3 text-sm">
                <span>{ts[0]!.client_name} <span className="muted">· {[...new Set(ts.flatMap((t) => t.scopes))].join(" ")} · {ts.length} token{ts.length === 1 ? "" : "s"}</span></span>
                <fetcher.Form method="post"><input type="hidden" name="intent" value="revoke" /><input type="hidden" name="id" value={id} /><button className="btn btn-sm btn-danger" type="submit">Revoke</button></fetcher.Form>
              </li>
            ))}
          </ul>
        )}
        {actionData && "error" in actionData && actionData.error && <p className="mt-2 text-sm" style={{ color: "var(--danger)" }}>{actionData.error}</p>}
      </section>

      <section>
        <h2 className="mb-1 text-xl font-semibold">Account</h2>
        <p className="text-sm muted">Deleting your account removes your lists and notes and anonymizes your comments on others' lists. It arrives with the social step.</p>
      </section>
    </main>
  );
}
