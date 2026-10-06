import { redirect, type RouterContextProvider } from "react-router";
import { apiCall, envOf } from "./api.server";
import { linkKeyFor, readCookie, setLinkKeyCookie, tokenQuery } from "./cookies.server";
import { typeFromKey, type Item, type Collection, type Grant } from "./types";
import { collectionPath } from "./urls";

type Ctx = Pick<RouterContextProvider, "get">;

export interface CollectionData {
  collection: Collection;
  acl: { grants: Grant[]; link: string | null } | null;
  token: string | null;
  canonical: string;
  basePath: string;
  savedMode: boolean;
}

async function withAcl(context: Ctx, request: Request, collection: Collection, token: string | null, basePath: string, savedMode = false): Promise<CollectionData> {
  // Activity loads when its panel opens (plans/17); only the share settings ride along.
  const admin = collection.role === "admin";
  const acl = admin && !savedMode ? await apiCall<{ grants: Grant[]; link: string | null }>(context, request, `/collections/${collection.id}/acl`) : null;
  const env = envOf(context);
  return {
    collection,
    acl: acl?.ok ? acl.data : null,
    token,
    canonical: `${env.PUBLIC_ORIGIN}${collectionPath(collection, false)}`,
    basePath,
    savedMode,
  };
}

/** The page's tag filter, passed on to the API so a long list filters on the server (plans/20). */
function tagQuery(request: Request): string {
  const tag = new URL(request.url).searchParams.get("tag");
  return tag ? `?tag=${encodeURIComponent(tag)}` : "";
}

/** The ids of every collection this browser holds a link key for. */
function keyedIds(request: Request): string[] {
  const header = request.headers.get("cookie") ?? "";
  return [...header.matchAll(/(?:^|;\s*)lk_([0-9A-Z]{26})=/g)].map((m) => m[1]!);
}

/** /@{handle}/{slug}: resolves through the API's redirect tables and sends old addresses to the current one. */
export async function loadBySlug(context: Ctx, request: Request, handleAt: string, slug: string): Promise<CollectionData> {
  // /c/{id}/e/{entity} and the modes rank above the splat route, so the
  // permanent form with a child path lands here: hand it to the redirect.
  if (handleAt === "c") {
    const rest = new URL(request.url).pathname.split("/").slice(3).join("/");
    throw await redirectFromId(context, request, slug, rest);
  }
  if (!handleAt.startsWith("@")) throw new Response("Not found", { status: 404 });
  const handle = handleAt.slice(1);
  const url = new URL(request.url);
  let res = await apiCall<Collection>(context, request, `/people/${encodeURIComponent(handle)}/collections/${encodeURIComponent(slug)}${tagQuery(request)}`);
  let token: string | null = null;
  if (res.status === 404) {
    // A link grant's key is held per collection id; try each one this browser carries.
    for (const id of keyedIds(request)) {
      const key = linkKeyFor(request, id);
      const r = await apiCall<Collection>(context, request, `/collections/${id}${tokenQuery(key)}`);
      if (r.ok && r.data.owner.handle === handle && r.data.slug === slug) {
        res = r;
        token = key;
        break;
      }
    }
  }
  if (res.status === 404) throw new Response("Not found", { status: 404 });
  if (!res.ok) throw new Response("Error", { status: res.status });
  const c = res.data;
  if (!token) token = linkKeyFor(request, c.id);
  const canonicalPath = collectionPath(c, false);
  const here = `/${handleAt}/${slug}`;
  if (canonicalPath !== here) {
    throw redirect(url.pathname.replace(here, canonicalPath) + url.search);
  }
  return withAcl(context, request, c, token, canonicalPath);
}

/** /c/{id}: exchanges ?key= for a cookie, then redirects to the readable form, keeping any child path. */
export async function redirectFromId(context: Ctx, request: Request, id: string, rest: string): Promise<Response> {
  const url = new URL(request.url);
  const key = url.searchParams.get("key") ?? url.searchParams.get("token");
  const token = key ?? linkKeyFor(request, id);
  const res = await apiCall<Collection>(context, request, `/collections/${id}${tokenQuery(token)}`);
  if (res.status === 404) throw new Response("Not found", { status: 404 });
  if (!res.ok) throw new Response("Error", { status: res.status });
  url.searchParams.delete("key");
  url.searchParams.delete("token");
  const me = readCookie(request, "session");
  const target = `${collectionPath(res.data, false)}${rest ? `/${rest}` : ""}${url.search}`;
  const headers = new Headers({ location: target });
  // A key is kept only when it opened something the session could not already see.
  if (key && !(me && res.data.role === "admin")) headers.append("set-cookie", setLinkKeyCookie(id, key, url.protocol === "https:"));
  return new Response(null, { status: 302, headers });
}

export async function loadSaved(context: Ctx, request: Request): Promise<CollectionData> {
  const res = await apiCall<Collection>(context, request, `/me/saved${tagQuery(request)}`);
  if (res.status === 401) throw redirect("/login?next=/saved");
  if (!res.ok) throw new Response("Error", { status: res.status });
  return withAcl(context, request, res.data, null, "/saved", true);
}

type Fail = { error: string } | null | { redirect: string };

/** Every write the collection page and its modes make, as one action (plans/09, Collection). */
export async function collectionAction(context: Ctx, request: Request, id: string): Promise<Fail> {
  const form = await request.formData();
  const intent = String(form.get("intent"));
  const fail = (res: { ok: boolean; data: unknown }) => (res.ok ? null : { error: (res.data as { message?: string })?.message ?? (res.data as { error?: string })?.error ?? "Failed" });
  const ids = () => form.getAll("item_id").map(String).filter(Boolean);
  switch (intent) {
    case "link":
      return fail(await apiCall(context, request, `/collections/${id}/link`, { method: "POST", json: { regenerate: form.get("regenerate") === "1", role: String(form.get("role") ?? "view") } }));
    case "revoke_link":
      return fail(await apiCall(context, request, `/collections/${id}/link`, { method: "DELETE" }));
    case "grant":
      return fail(await apiCall(context, request, `/collections/${id}/grants`, { method: "POST", json: { principal_kind: form.get("principal_kind"), principal_id: form.get("principal_id") || undefined, role: form.get("role") ?? "view" } }));
    case "revoke":
      return fail(await apiCall(context, request, `/collections/${id}/grants`, { method: "DELETE", json: { principal_kind: form.get("principal_kind"), principal_id: form.get("principal_id") || undefined } }));
    case "preset": {
      // One preset at a time: the public, friends, and link grants are replaced; named grants stay.
      const preset = String(form.get("preset"));
      const current = String(form.get("current") ?? "");
      if (current === "public") await apiCall(context, request, `/collections/${id}/grants`, { method: "DELETE", json: { principal_kind: "public" } });
      if (current === "friends") await apiCall(context, request, `/collections/${id}/grants`, { method: "DELETE", json: { principal_kind: "friends" } });
      if (current === "link" && preset !== "link") await apiCall(context, request, `/collections/${id}/link`, { method: "DELETE" });
      if (preset === "public") return fail(await apiCall(context, request, `/collections/${id}/grants`, { method: "POST", json: { principal_kind: "public", role: "view" } }));
      if (preset === "friends") return fail(await apiCall(context, request, `/collections/${id}/grants`, { method: "POST", json: { principal_kind: "friends", role: "view" } }));
      if (preset === "link") return fail(await apiCall(context, request, `/collections/${id}/link`, { method: "POST", json: { regenerate: false, role: "view" } }));
      return null;
    }
    case "remove": {
      const list = ids();
      if (list.length === 1) return fail(await apiCall(context, request, `/collections/${id}/items/${list[0]}`, { method: "DELETE" }));
      return fail(await apiCall(context, request, `/collections/${id}/items/remove`, { method: "POST", json: { item_ids: list } }));
    }
    case "move_to":
      return fail(await apiCall(context, request, `/collections/${id}/items/move`, { method: "POST", json: { item_ids: ids(), to: String(form.get("to")) } }));
    case "add_to": {
      const entityIds = form.getAll("entity_id").map(String);
      return fail(await apiCall(context, request, `/collections/${String(form.get("to"))}/items`, { method: "POST", json: { items: entityIds.map((entity_id) => ({ entity_id })) } }));
    }
    case "replace": {
      // A thing edited in its renderer: the draft becomes a new entity in the item's place (plans/13, Edit).
      const entity = { media_type: String(form.get("media_type")), subtype: String(form.get("subtype") ?? "") || undefined, body: String(form.get("body") ?? ""), title: String(form.get("title") ?? "") || undefined };
      const res = await apiCall<Item>(context, request, `/collections/${id}/items/${form.get("item_id")}/entity`, { method: "PUT", json: { entity } });
      if (res.ok && form.get("return_to")) return { redirect: `${form.get("return_to")}${res.data.entity.id}` };
      return fail(res);
    }
    case "note":
      return fail(await apiCall(context, request, `/collections/${id}/items/${form.get("item_id")}`, { method: "PATCH", json: { note: String(form.get("note") ?? "").trim() || null } }));
    case "reorder": {
      const after = form.get("after");
      return fail(await apiCall(context, request, `/collections/${id}/reorder`, { method: "POST", json: { item_id: form.get("item_id"), after: after === "" || after === null ? null : after } }));
    }
    case "follow":
      return fail(await apiCall(context, request, `/collections/${id}/follow`, { method: form.get("on") === "1" ? "PUT" : "DELETE" }));
    case "duplicate": {
      const res = await apiCall<Collection>(context, request, `/collections/${id}/duplicate`, { method: "POST", json: {} });
      if (res.ok) return { redirect: collectionPath(res.data) };
      return fail(res);
    }
    case "edit": {
      const json: Record<string, unknown> = {};
      const title = String(form.get("title") ?? "").trim();
      if (title) json.title = title;
      if (form.has("description")) json.description = String(form.get("description") ?? "").trim() || null;
      const slug = String(form.get("slug") ?? "").trim();
      if (slug) json.slug = slug;
      const view = String(form.get("default_view") ?? "");
      if (form.has("default_view")) json.default_view = view || null;
      if (form.has("type")) {
        // Empty returns the collection to inference from its items (plans/15).
        const type = typeFromKey(String(form.get("type") ?? ""));
        json.item_type = type?.media_type ?? null;
        json.item_subtype = type?.subtype ?? null;
      }
      if (form.has("display_fields")) {
        // Each display field left at the type's default stays unset; none set clears the override (plans/20).
        const display: Record<string, unknown> = {};
        for (const k of ["preview", "align", "caption"]) {
          const v = String(form.get(`display_${k}`) ?? "");
          if (v) display[k] = v;
        }
        const frame = String(form.get("display_frame") ?? "");
        if (frame) display.frame = frame === "on";
        json.display = Object.keys(display).length ? display : null;
      }
      const res = await apiCall<Collection>(context, request, `/collections/${id}`, { method: "PATCH", json });
      if (res.ok && slug && res.data.slug !== form.get("was_slug")) return { redirect: collectionPath(res.data) };
      return fail(res);
    }
    case "tags": {
      // Comma-separated, as typed; the API normalizes them, so a space inside a tag becomes a hyphen (plans/20).
      const tags = String(form.get("tags") ?? "").split(/[,\n]/).map((t) => t.trim()).filter(Boolean);
      return fail(await apiCall(context, request, `/collections/${id}/items/${form.get("item_id")}`, { method: "PATCH", json: { tags } }));
    }
    case "delete": {
      const res = await apiCall(context, request, `/collections/${id}`, { method: "DELETE" });
      if (res.ok) return { redirect: "/" };
      return fail(res);
    }
    default:
      return { error: "Unknown action" };
  }
}
