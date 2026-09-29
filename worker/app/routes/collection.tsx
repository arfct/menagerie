import { useEffect, useRef, useState } from "react";
import { Form, Link, useFetcher, useNavigation } from "react-router";
import type { Route } from "./+types/collection";
import { ItemRow } from "../components/ItemRow";
import { RenderFrame } from "../components/RenderFrame";
import { featureCollection, placeFeatures } from "../lib/geo";
import { ShareSheet } from "../components/ShareSheet";
import { apiCall, envOf } from "../lib/api.server";
import { timeAgo } from "../lib/format";
import type { Activity, Collection, Grant, Item } from "../lib/types";
import { useRoot } from "../root";

// The collection page. Works logged out for link and public grants, carries
// OpenGraph tags and h-feed/h-entry markup, and adds noindex for link
// grants (plans/03, Access; plans/05, Microformats).

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  const q = token ? `?token=${encodeURIComponent(token)}` : "";
  const res = await apiCall<Collection>(context, request, `/collections/${params.id}${q}`);
  if (res.status === 404) throw new Response("Not found", { status: 404 });
  if (!res.ok) throw new Response("Error", { status: res.status });
  const collection = res.data;
  const admin = collection.role === "admin";
  const [acl, activity] = await Promise.all([
    admin ? apiCall<{ grants: Grant[]; link: string | null }>(context, request, `/collections/${params.id}/acl`) : null,
    apiCall<{ items: Activity[] }>(context, request, `/collections/${params.id}/activity${q}`),
  ]);
  const env = envOf(context);
  return {
    collection,
    acl: acl?.ok ? acl.data : null,
    activity: activity.ok ? activity.data.items.slice(0, 10) : [],
    token,
    canonical: `${env.PUBLIC_ORIGIN}/c/${collection.id}`,
  };
}

export function meta({ data }: Route.MetaArgs) {
  if (!data) return [{ title: "Not found" }];
  const c = data.collection;
  const description = c.description ?? `${c.item_count} ${c.item_count === 1 ? "item" : "items"} by @${c.owner.handle}`;
  const tags: Record<string, string>[] = [
    { title: `${c.title} · Collections` },
    { name: "description", content: description },
    { property: "og:title", content: c.title },
    { property: "og:description", content: description },
    { property: "og:type", content: "article" },
    { property: "og:url", content: data.canonical },
    { property: "og:site_name", content: "Collections" },
    { name: "twitter:card", content: "summary" },
  ];
  tags.push({ property: "og:image", content: `${data.canonical.replace(/\/c\//, "/api/collections/")}/og.png${data.token ? `?token=${encodeURIComponent(data.token)}` : ""}` });
  tags.push({ property: "og:image:width", content: "1200" });
  tags.push({ property: "og:image:height", content: "630" });
  if (c.visibility !== "public") tags.push({ name: "robots", content: "noindex" });
  return tags;
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const form = await request.formData();
  const intent = String(form.get("intent"));
  const id = params.id;
  const fail = (res: { ok: boolean; data: unknown }) => (res.ok ? null : { error: (res.data as { message?: string; error?: string })?.message ?? (res.data as { error?: string })?.error ?? "Failed" });
  switch (intent) {
    case "link":
      return fail(await apiCall(context, request, `/collections/${id}/link`, { method: "POST", json: { regenerate: form.get("regenerate") === "1" } }));
    case "revoke_link":
      return fail(await apiCall(context, request, `/collections/${id}/link`, { method: "DELETE" }));
    case "grant":
      return fail(await apiCall(context, request, `/collections/${id}/grants`, { method: "POST", json: { principal_kind: form.get("principal_kind"), principal_id: form.get("principal_id") || undefined, role: form.get("role") ?? "view" } }));
    case "revoke":
      return fail(await apiCall(context, request, `/collections/${id}/grants`, { method: "DELETE", json: { principal_kind: form.get("principal_kind"), principal_id: form.get("principal_id") || undefined } }));
    case "remove":
      return fail(await apiCall(context, request, `/collections/${id}/items/${form.get("item_id")}`, { method: "DELETE" }));
    case "note":
      return fail(await apiCall(context, request, `/collections/${id}/items/${form.get("item_id")}`, { method: "PATCH", json: { note: String(form.get("note") ?? "").trim() || null } }));
    case "move": {
      const after = form.get("after");
      return fail(await apiCall(context, request, `/collections/${id}/reorder`, { method: "POST", json: { item_id: form.get("item_id"), after: after === "" ? null : after } }));
    }
    case "follow":
      return fail(await apiCall(context, request, `/collections/${id}/follow`, { method: form.get("on") === "1" ? "PUT" : "DELETE" }));
    case "duplicate": {
      const res = await apiCall<Collection>(context, request, `/collections/${id}/duplicate`, { method: "POST", json: {} });
      if (res.ok) return { redirect: `/c/${res.data.id}` };
      return fail(res);
    }
    case "rename":
      return fail(await apiCall(context, request, `/collections/${id}`, { method: "PATCH", json: { title: String(form.get("title") ?? "").trim(), description: String(form.get("description") ?? "").trim() || null } }));
    case "delete": {
      const res = await apiCall(context, request, `/collections/${id}`, { method: "DELETE" });
      if (res.ok) return { redirect: "/" };
      return fail(res);
    }
    case "add": {
      const text = String(form.get("hint") ?? "").trim();
      if (!text) return { error: "Type a name, paste a URL, or paste JSON" };
      const isUrl = /^https?:\/\//i.test(text);
      const isJson = text.startsWith("{");
      const item = isJson
        ? { entity: { media_type: "application/ld+json", body: text, title: jsonLdName(text) } }
        : { resolve: { type: "application/ld+json", hint: isUrl ? { url: text } : { text } } };
      const res = await apiCall<{ added: Item[]; unresolved: unknown[] }>(context, request, `/collections/${id}/items`, { method: "POST", json: { items: [item] } });
      if (!res.ok) return fail(res);
      if (res.data.added.length === 0) return { error: isUrl ? "Nothing known at that URL yet. Paste its JSON-LD, or add the place from a map in a later step." : "No match. Try a URL or paste JSON-LD." };
      return null;
    }
    default:
      return { error: "Unknown action" };
  }
}

/** The schema.org name of pasted JSON-LD, used as the entity title. */
function jsonLdName(text: string): string | undefined {
  try {
    const name = (JSON.parse(text) as { name?: unknown }).name;
    return typeof name === "string" && name.trim() ? name.trim() : undefined;
  } catch {
    return undefined;
  }
}

export default function CollectionPage({ loaderData, actionData }: Route.ComponentProps) {
  const { collection: c, acl, activity, token } = loaderData;
  const root = useRoot();
  const [sharing, setSharing] = useState(false);
  const [editing, setEditing] = useState(false);
  const addForm = useRef<HTMLFormElement>(null);
  const navigation = useNavigation();
  // A successful add returns null; clear the field then, and keep it on error.
  useEffect(() => {
    if (navigation.state === "idle" && actionData === null) addForm.current?.reset();
  }, [navigation.state, actionData]);
  const fetcher = useFetcher();
  const canEdit = c.role === "edit" || c.role === "admin";
  const admin = c.role === "admin";
  const signedIn = Boolean(root?.me);
  const tokenQuery = token ? `?token=${encodeURIComponent(token)}` : "";
  const features = placeFeatures(c.items);
  if (actionData && "redirect" in actionData && actionData.redirect && typeof window !== "undefined") window.location.assign(actionData.redirect);

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 h-feed">
      <header className="flex flex-col gap-2">
        {editing ? (
          <Form method="post" className="card flex flex-col gap-2 p-3" onSubmit={() => setEditing(false)}>
            <input type="hidden" name="intent" value="rename" />
            <input className="input text-lg font-semibold" name="title" defaultValue={c.title} required maxLength={200} />
            <textarea className="input" name="description" defaultValue={c.description ?? ""} rows={2} maxLength={5000} placeholder="Description" />
            <div className="flex gap-2"><button className="btn btn-primary btn-sm" type="submit">Save</button><button className="btn btn-sm" type="button" onClick={() => setEditing(false)}>Cancel</button></div>
          </Form>
        ) : (
          <>
            <h1 className="p-name text-2xl font-semibold">{c.title}</h1>
            {c.description && <p className="p-summary">{c.description}</p>}
          </>
        )}
        <p className="text-sm muted">
          by <Link to={`/p/${c.owner.handle}`} className="p-author h-card">@{c.owner.handle}</Link> · {c.item_count} {c.item_count === 1 ? "item" : "items"} · {c.visibility}
          {c.kind !== "list" && ` · ${c.kind}`} · updated <time className="dt-updated" dateTime={c.updated_at}>{timeAgo(c.updated_at)}</time>
          {c.derived_from && <> · <Link to={`/c/${c.derived_from}`}>via another list</Link></>}
        </p>
        <div className="flex flex-wrap gap-2">
          {admin && <button className="btn btn-sm" type="button" onClick={() => setSharing(true)}>Share</button>}
          {admin && <button className="btn btn-sm" type="button" onClick={() => setEditing((v) => !v)}>Edit</button>}
          {signedIn && !admin && (
            <fetcher.Form method="post"><input type="hidden" name="intent" value="follow" /><input type="hidden" name="on" value="1" /><button className="btn btn-sm" type="submit">Follow</button></fetcher.Form>
          )}
          {signedIn && <fetcher.Form method="post"><input type="hidden" name="intent" value="duplicate" /><button className="btn btn-sm" type="submit">Duplicate</button></fetcher.Form>}
          <a className="btn btn-sm no-underline" href={`/api/collections/${c.id}/export?format=json${token ? `&token=${encodeURIComponent(token)}` : ""}`}>Export</a>
          {!signedIn && <Link to={`/login?next=${encodeURIComponent(`/c/${c.id}${tokenQuery}`)}`} className="btn btn-sm no-underline">Sign in to save</Link>}
        </div>
        {actionData && "error" in actionData && actionData.error && <p className="text-sm" style={{ color: "var(--danger)" }}>{actionData.error}</p>}
      </header>

      {canEdit && (
        <Form method="post" className="flex gap-2" ref={addForm}>
          <input type="hidden" name="intent" value="add" />
          <input className="input" name="hint" placeholder="Add: a name, a URL, or pasted JSON-LD" aria-label="Add an item" />
          <button className="btn" type="submit">Add</button>
        </Form>
      )}

      {features.length > 0 && root?.renderOrigin && (
        <RenderFrame entity={{ id: c.id, media_type: "application/geo+json", subtype: null, title: c.title }} body={featureCollection(features)} height={360} />
      )}

      {c.items.length === 0 ? (
        <p className="muted text-sm">Nothing here yet.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {c.items.map((item, i) => (
            <div key={item.id} className="h-entry">
              <ItemRow item={item} showAdder={c.owner.id !== item.added_by.id || Boolean(item.via)}>
                {canEdit && (
                  <>
                    {c.kind !== "ranked" && i > 0 && (
                      <fetcher.Form method="post"><input type="hidden" name="intent" value="move" /><input type="hidden" name="item_id" value={item.id} /><input type="hidden" name="after" value={i >= 2 ? c.items[i - 2]!.id : ""} /><button className="btn btn-sm" type="submit" aria-label="Move up">↑</button></fetcher.Form>
                    )}
                    <details className="relative">
                      <summary className="btn btn-sm list-none">Note</summary>
                      <fetcher.Form method="post" className="card absolute right-0 z-10 mt-1 flex w-64 flex-col gap-2 p-2">
                        <input type="hidden" name="intent" value="note" /><input type="hidden" name="item_id" value={item.id} />
                        <textarea className="input" name="note" defaultValue={item.note ?? ""} rows={3} maxLength={5000} />
                        <button className="btn btn-sm btn-primary self-end" type="submit">Save</button>
                      </fetcher.Form>
                    </details>
                    <fetcher.Form method="post" onSubmit={(e) => { if (!confirm("Remove this item?")) e.preventDefault(); }}><input type="hidden" name="intent" value="remove" /><input type="hidden" name="item_id" value={item.id} /><button className="btn btn-sm btn-danger" type="submit">Remove</button></fetcher.Form>
                  </>
                )}
              </ItemRow>
            </div>
          ))}
        </ol>
      )}

      {activity.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold muted">Activity</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {activity.map((a) => (
              <li key={a.seq} className="muted">
                {a.actor ? <Link to={`/p/${a.actor.handle}`}>@{a.actor.handle}</Link> : "someone"}{a.via ? ` (via ${a.via})` : ""} {a.verb}
                {a.target?.title ? ` ${a.target.title}` : ""} · {timeAgo(a.at)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {admin && c.kind !== "saved" && (
        <Form method="post" className="mt-4" onSubmit={(e) => { if (!confirm(`Delete “${c.title}”? This cannot be undone.`)) e.preventDefault(); }}>
          <input type="hidden" name="intent" value="delete" />
          <button className="btn btn-sm btn-danger" type="submit">Delete list</button>
        </Form>
      )}

      {sharing && acl && <ShareSheet collection={c} acl={acl} onClose={() => setSharing(false)} />}
    </main>
  );
}
