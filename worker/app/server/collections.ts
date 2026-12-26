import { notFound, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { apiCall, env, errorOf, passCookies, requestUrl } from "../lib/api.server";
import { worker } from "../lib/cloudflare.server";
import { keyLanding, linkKeyFor, readCookie, tokenQuery } from "../lib/cookies.server";
import { typeFromKey, type AccessRequest, type Collection, type CollectionSummary, type Grant, type Item, type PendingGrant, type Preview } from "../lib/types";
import { collectionPath, idOfSegment, thingSegment } from "../lib/urls";

// Collections, as the pages read and write them (plans/23): each call runs
// on the server against the API in process.

/** What an admin sees of who has access (plans/09, plans/26): grants, the link, email invites not yet claimed, and open requests. */
export interface Acl { grants: Grant[]; link: string | null; pending?: PendingGrant[]; requests?: AccessRequest[] }

export interface CollectionData {
  collection: Collection;
  acl: Acl | null;
  token: string | null;
  canonical: string;
  basePath: string;
  savedMode: boolean;
}

async function withAcl(collection: Collection, token: string | null, basePath: string, savedMode = false): Promise<CollectionData> {
  // Activity loads when its panel opens (plans/17); only the share settings ride along.
  const admin = collection.role === "admin";
  const acl = admin && !savedMode ? await apiCall<Acl>(`/collections/${collection.id}/acl`) : null;
  return { collection, acl: acl?.ok ? acl.data : null, token, canonical: `${env().PUBLIC_ORIGIN}${collectionPath(collection, false)}`, basePath, savedMode };
}

/** The ids of every collection this browser holds a link key for. */
function keyedIds(request: Request): string[] {
  const header = request.headers.get("cookie") ?? "";
  return [...header.matchAll(/(?:^|;\s*)lk_([0-9A-Z]{26})=/g)].map((m) => m[1]!);
}

const tagQuery = (tag: string | null | undefined, first = true) => (tag ? `${first ? "?" : "&"}tag=${encodeURIComponent(tag)}` : "");
/** The path with the items' order asked for, when one is. */
/** The order as the API takes it; one person's ranking, `rank@handle` in the page's address, is the rank sort with a ranker (plans/54). */
const withSort = (path: string, sort: string | null | undefined) => {
  if (!sort) return path;
  const join = path.includes("?") ? "&" : "?";
  const one = /^rank@(.+)$/.exec(sort);
  return one ? `${path}${join}sort=rank&ranker=${encodeURIComponent(one[1]!)}` : `${path}${join}sort=${encodeURIComponent(sort)}`;
};

/** The person's own collections, with Saved first: what the add flow and the menus choose from. */
export const listCollections = createServerFn().handler(async (): Promise<{ signedIn: boolean; collections: CollectionSummary[] }> => {
  const [saved, mine] = await Promise.all([apiCall<CollectionSummary>("/me/saved?limit=0"), apiCall<{ items: CollectionSummary[] }>("/collections")]);
  return { signedIn: saved.status !== 401, collections: [...(saved.ok ? [saved.data] : []), ...(mine.ok ? mine.data.items : [])] };
});

/** The Collections page: own, shared with you, followed, and Saved's types. */
export type CollectionSort = "added" | "updated" | "name";
const isSort = (s: unknown): s is CollectionSort => s === "added" || s === "updated" || s === "name";

/**
 * Collections (plans/11), in the order the person chose: ?sort= for this
 * visit, else the order they saved as their default, else newest first.
 */
export const getCollectionsPage = createServerFn()
  .validator((d: { sort?: string }) => d)
  .handler(async ({ data }) => {
  const asked = isSort(data.sort) ? data.sort : null;
  const meFirst = await apiCall<{ id: string; collections_sort?: string | null }>("/me");
  if (!meFirst.ok) throw redirect({ href: "/login?next=/collections" });
  const savedSort: CollectionSort = isSort(meFirst.data.collections_sort) ? meFirst.data.collections_sort : "added";
  const sort: CollectionSort = asked ?? savedSort;
  const q = `sort=${sort}`;
  const [me, mine, shared, followed, saved] = await Promise.all([
    Promise.resolve(meFirst),
    apiCall<{ items: CollectionSummary[] }>(`/collections?${q}`),
    apiCall<{ items: CollectionSummary[] }>(`/collections?shared=true&${q}`),
    apiCall<{ items: CollectionSummary[] }>(`/collections?followed=true&${q}`),
    apiCall<Collection>("/me/saved"),
  ]);
  if (!me.ok) throw redirect({ href: "/login?next=/collections" });
  const own = (mine.ok ? mine.data.items : []).filter((c) => c.owner.id === me.data.id && c.kind !== "saved");
  // Saved's types are synthetic collections (plans/15): one card per type, opening the chip's view, with
  // the first four of that type from Saved's first page as its cover.
  const previews = new Map<string, Preview[]>();
  for (const i of saved.ok ? saved.data.items : []) {
    const key = `${i.entity.media_type};${i.entity.subtype ?? ""}`;
    const list = previews.get(key) ?? [];
    if (list.length < 4) list.push({ entity_id: i.entity.id, media_type: i.entity.media_type, subtype: i.entity.subtype ?? null, title: i.entity.title ?? null, preview_url: i.entity.preview_url ?? null, preview_hash: i.entity.preview_hash ?? null, preview_width: i.entity.preview_width ?? null, preview_height: i.entity.preview_height ?? null });
    previews.set(key, list);
  }
  const savedTypes = (saved.ok ? saved.data.types ?? [] : []).map((t) => ({ ...t, previews: previews.get(`${t.media_type};${t.subtype ?? ""}`) ?? [] }));
  return { own, shared: shared.ok ? shared.data.items : [], followed: followed.ok ? followed.data.items : [], savedTypes, sort, savedSort };
  });

/** Keeps an order as the person's Collections default (plans/11); newest first is no saved order at all. */
export const saveCollectionsSort = createServerFn({ method: "POST" })
  .validator((form: FormData) => form)
  .handler(async ({ data: form }): Promise<{ error?: string } | null> => {
    const sort = String(form.get("sort") ?? "");
    if (!isSort(sort)) return { error: "Unknown order" };
    const res = await apiCall("/me", { method: "PATCH", json: { collections_sort: sort === "added" ? null : sort } });
    return res.ok ? null : { error: "Could not save that order" };
});

/** /@{handle}/{slug}: resolves through the API's redirect tables and sends old addresses to the current one. */
export const getCollection = createServerFn()
  .validator((d: { handleAt: string; slug: string; tag?: string | null; token?: string | null; rest?: string; sort?: string | null }) => d)
  .handler(async ({ data: { handleAt, slug, tag, token: given, rest, sort } }): Promise<CollectionData> => {
    if (!handleAt.startsWith("@")) throw notFound();
    const { request } = worker();
    const handle = handleAt.slice(1);
    let res = await apiCall<Collection>(withSort(`/people/${encodeURIComponent(handle)}/collections/${encodeURIComponent(slug)}${tagQuery(tag)}${tokenQuery(given ?? null, !tag)}`, sort));
    let token: string | null = given ?? null;
    if (res.status === 404) {
      // A link grant's key is held per collection id; try each one this browser carries.
      for (const id of keyedIds(request)) {
        const key = linkKeyFor(request, id);
        const r = await apiCall<Collection>(withSort(`/collections/${id}${tokenQuery(key)}${tagQuery(tag, !key)}`, sort));
        if (r.ok && r.data.owner.handle === handle && r.data.slug === slug) {
          res = r;
          token = key;
          break;
        }
      }
    }
    if (res.status === 404) throw notFound();
    if (!res.ok) throw new Error(`Could not load the collection (${res.status})`);
    const c = res.data;
    if (!token) token = linkKeyFor(request, c.id);
    const canonicalPath = collectionPath(c, false);
    const here = `/${handleAt}/${slug}`;
    if (canonicalPath !== here) {
      const url = requestUrl();
      throw redirect({ href: `${canonicalPath}${rest ? `/${rest}` : ""}${url.search}` });
    }
    return withAcl(c, token, canonicalPath);
  });

/** One more page of a collection's items (plans/24): what the page asks for as the reader scrolls. */
export const getCollectionPage = createServerFn()
  .validator((d: { id: string; cursor: string; tag?: string | null; token?: string | null; sort?: string | null }) => d)
  .handler(async ({ data: { id, cursor, tag, token, sort } }): Promise<{ items: Item[]; next: string | null }> => {
    const key = token ?? linkKeyFor(worker().request, id);
    const res = await apiCall<Collection>(withSort(`/collections/${id}?cursor=${encodeURIComponent(cursor)}${tagQuery(tag, false)}${tokenQuery(key, false)}`, sort));
    if (!res.ok) throw new Error(`Could not load more (${res.status})`);
    return { items: res.data.items, next: res.data.next ?? null };
  });

/** /i/{token}: the signed-in opener joins the collection's people (plans/24) and lands on it; signed out, they sign in first. */
type InviteLanding =
  | { error: string }
  | { invite: { title: string; by: { display_name: string; handle: string } | null }; next: string }
  | { emailInvite: { token: string; kind: "collection" | "friend"; title: string | null; by: { display_name: string; handle: string } | null }; me: { handle: string } | null; next: string };

/**
 * An invite link (plans/24). Signed in, it opens: the opener joins the
 * collection's people and lands on it. Signed out, including crawlers,
 * it is a landing that says who invites to what, with a sign-in that
 * comes back here. Friend links live at the person's profile (plans/26).
 */
export const acceptInvite = createServerFn()
  .validator((d: { token: string }) => d)
  .handler(async ({ data: { token } }): Promise<InviteLanding> => {
    const stale = { error: "This invite link is no longer valid. Ask whoever sent it for a new one." };
    const here = `/i/${token}`;
    const signedIn = Boolean(readCookie(worker().request, "session"));
    // An emailed invite (plans/44) is accepted by a click, never by opening.
    const peeked = await apiCall<{ kind: "collection" | "person" | "email"; invite?: "collection" | "friend"; collection?: { title: string }; by?: { display_name: string; handle: string } }>(`/invites/${encodeURIComponent(token)}`);
    if (peeked.ok && peeked.data.kind === "email") {
      const me = signedIn ? await apiCall<{ handle: string }>("/me") : null;
      return {
        emailInvite: { token, kind: peeked.data.invite ?? "collection", title: peeked.data.collection?.title ?? null, by: peeked.data.by ?? null },
        me: me?.ok ? { handle: me.data.handle } : null,
        next: here,
      };
    }
    if (!signedIn) {
      if (!peeked.ok || !peeked.data.collection) return stale;
      return { invite: { title: peeked.data.collection.title, by: peeked.data.by ?? null }, next: here };
    }
    const res = await apiCall<{ kind: "collection" | "person"; collection?: CollectionSummary }>(`/invites/${encodeURIComponent(token)}`, { method: "POST" });
    if (res.status === 401) throw redirect({ href: `/login?next=${encodeURIComponent(here)}` });
    if (res.ok && res.data.collection) throw redirect({ href: collectionPath(res.data.collection, false) });
    return res.status === 404 ? stale : { error: "Could not open this invite." };
  });

/**
 * Accepts an emailed invite (plans/44). Signed in, as the viewer: the
 * collection, and the invited address added to the account. Signed out,
 * "continue as" the invited address: the API signs in as it, accepts, and
 * sets the session cookie, which passes on to the browser.
 */
export const acceptEmailInvite = createServerFn({ method: "POST" })
  .validator((form: FormData) => form)
  .handler(async ({ data: form }): Promise<{ error: string | null; redirect?: string; load?: string }> => {
    const token = String(form.get("token") ?? "");
    if (form.get("intent") === "continue") {
      const res = await apiCall(`/auth/invite/${encodeURIComponent(token)}`, { method: "POST" });
      if (res.status === 302) {
        passCookies(res.headers);
        // A new viewer: the page loads whole, so every part of it knows who is signed in.
        return { error: null, load: res.headers.get("location") ?? "/" };
      }
      return { error: errorOf(res, "This invite is no longer valid") ?? "This invite is no longer valid" };
    }
    const res = await apiCall<{ collection?: CollectionSummary; person?: { handle: string }; email_added?: boolean }>(`/invites/${encodeURIComponent(token)}`, { method: "POST" });
    const opened = res.ok ? (res.data.collection ? collectionPath(res.data.collection, false) : res.data.person ? `/@${res.data.person.handle}` : null) : null;
    // A new address on the account: the welcome page shows it, with the way to remove it (plans/45).
    if (opened) return { error: null, redirect: res.data.email_added ? `/welcome?next=${encodeURIComponent(opened)}` : opened };
    return { error: errorOf(res, "Could not accept this invite") ?? "Could not accept this invite" };
  });

/** /c/{title-slug}-{id} (plans/68), or /c/{id}: moves to the readable address, exchanging ?key= for a cookie on the way and keeping any child path. */
export const resolveCollectionId = createServerFn()
  .validator((d: { id: string; rest: string; key?: string | null }) => d)
  .handler(async ({ data: { id: segment, rest, key } }) => {
    const { request } = worker();
    // The trailing id is the address; the title before it is for people to read.
    const id = idOfSegment(segment);
    // /c/{slug}, the address people guess from /@{handle}/{slug}: one of the signed-in person's own collections by that slug, or not found.
    if (!/^[0-9A-HJKMNP-TV-Z]{26}$/i.test(id)) {
      const me = readCookie(request, "session") ? await apiCall<{ handle: string }>("/me") : null;
      if (!me?.ok) throw notFound();
      const own = await apiCall<Collection>(`/people/${encodeURIComponent(me.data.handle)}/collections/${encodeURIComponent(id.toLowerCase())}`);
      if (!own.ok) throw notFound();
      throw redirect({ href: `${collectionPath(own.data, true)}${rest ? `/${rest}` : ""}`, statusCode: 302 });
    }
    const token = key ?? linkKeyFor(request, id);
    const res = await apiCall<Collection>(`/collections/${id}${tokenQuery(token)}`);
    if (res.status === 404) throw notFound();
    if (!res.ok) throw new Error(`Could not load the collection (${res.status})`);
    const url = requestUrl();
    // The page's own query rides along; a call from the client carries the server function's instead, which stays behind.
    const search = url.pathname.startsWith("/c/") ? url.search : "";
    const path = `${collectionPath(res.data, false)}${rest ? `/${rest}` : ""}`;
    if (key) followKey(request, res.data, { path, search, key, exchanged: false });
    throw redirect({ href: `${path}${search}`, statusCode: 302 });
  });

/** Redirects to where a link key's address goes next, with the cookie when it is new; returns when the page is to be read where it is. */
function followKey(request: Request, c: Collection, o: { path: string; search: string; key: string; exchanged: boolean }): void {
  const next = keyLanding(request, { ...o, collectionId: c.id, admin: Boolean(readCookie(request, "session")) && c.role === "admin" });
  if (!next) return;
  if (next.cookie) setResponseHeader("set-cookie", next.cookie);
  throw redirect({ href: next.href, statusCode: 302 });
}

/** /@{handle}/{slug}?key=, the address a link share hands out (plans/68), and the ?token= it moves to. A key that opens nothing is left to the page, which answers not found. */
export const openByKey = createServerFn()
  .validator((d: { handleAt: string; slug: string; rest: string; search: string; key: string; exchanged: boolean }) => d)
  .handler(async ({ data: { handleAt, slug, rest, search, key, exchanged } }): Promise<null> => {
    if (!handleAt.startsWith("@")) return null;
    const res = await apiCall<Collection>(`/people/${encodeURIComponent(handleAt.slice(1))}/collections/${encodeURIComponent(slug)}${tokenQuery(key)}`);
    if (res.ok) followKey(worker().request, res.data, { path: `${collectionPath(res.data, false)}${rest ? `/${rest}` : ""}`, search, key, exchanged });
    return null;
  });

export const getSaved = createServerFn()
  .validator((d: { tag?: string | null; sort?: string | null }) => d)
  .handler(async ({ data: { tag, sort } }): Promise<CollectionData> => {
    const res = await apiCall<Collection>(withSort(`/me/saved${tagQuery(tag)}`, sort));
    if (res.status === 401) throw redirect({ href: "/login?next=/saved" });
    if (!res.ok) throw new Error(`Could not load Saved (${res.status})`);
    return withAcl(res.data, null, "/saved", true);
  });

export type WriteResult = { error?: string | null; redirect?: string; url?: string } | null;

/** Every write the collection page and its modes make, as one call (plans/09, Collection). The form carries collection_id. */
export const collectionWrite = createServerFn({ method: "POST" })
  .validator((form: FormData) => form)
  .handler(async ({ data: form }): Promise<WriteResult> => {
    const id = String(form.get("collection_id") ?? "");
    const intent = String(form.get("intent"));
    const fail = (res: { ok: boolean; data: unknown }) => {
      const error = errorOf(res, "Failed");
      return error ? { error } : null;
    };
    const ids = () => form.getAll("item_id").map(String).filter(Boolean);
    switch (intent) {
      case "link": {
        const res = await apiCall<{ url: string }>(`/collections/${id}/link`, { method: "POST", json: { regenerate: form.get("regenerate") === "1", role: String(form.get("role") ?? "view") } });
        return res.ok ? { url: res.data.url } : fail(res);
      }
      case "resolve_request": {
        const decision = form.get("decision") === "granted" ? "granted" : "denied";
        return fail(await apiCall(`/collections/${id}/requests/${encodeURIComponent(String(form.get("request_id") ?? ""))}`, { method: "POST", json: { decision } }));
      }
      case "invite":
        // By email (plans/44): a grant when an account has the address, else an emailed invite that waits.
        return fail(await apiCall(`/collections/${id}/invites`, { method: "POST", json: { email: String(form.get("email") ?? "").trim(), role: form.get("role") ?? "view" } }));
      case "withdraw_invite":
        return fail(await apiCall(`/collections/${id}/invites/${encodeURIComponent(String(form.get("invite_id") ?? ""))}`, { method: "DELETE" }));
      case "invite_link": {
        // A link that adds whoever opens it as a person (plans/24); a link never grants admin.
        const role = String(form.get("role") ?? "view");
        const res = await apiCall<{ url: string }>(`/collections/${id}/invite-link`, { method: "POST", json: { role: role === "admin" ? "edit" : role, regenerate: form.get("regenerate") === "1" } });
        return res.ok ? { url: res.data.url } : fail(res);
      }
      case "revoke_link":
        return fail(await apiCall(`/collections/${id}/link`, { method: "DELETE" }));
      case "grant":
        return fail(await apiCall(`/collections/${id}/grants`, { method: "POST", json: { principal_kind: form.get("principal_kind"), principal_id: form.get("principal_id") || undefined, role: form.get("role") ?? "view" } }));
      case "transfer": {
        // The address follows the new owner's handle; the old one redirects.
        const res = await apiCall<CollectionSummary>(`/collections/${id}/owner`, { method: "POST", json: { person_id: String(form.get("person_id") ?? "") } });
        return res.ok ? { redirect: collectionPath(res.data, false) } : fail(res);
      }
      case "revoke":
        return fail(await apiCall(`/collections/${id}/grants`, { method: "DELETE", json: { principal_kind: form.get("principal_kind"), principal_id: form.get("principal_id") || undefined } }));
      case "preset": {
        // One preset at a time: the public, friends, and link grants are replaced; named grants stay.
        const preset = String(form.get("preset"));
        const current = String(form.get("current") ?? "");
        if (current === "public") await apiCall(`/collections/${id}/grants`, { method: "DELETE", json: { principal_kind: "public" } });
        if (current === "friends") await apiCall(`/collections/${id}/grants`, { method: "DELETE", json: { principal_kind: "friends" } });
        if (current === "link" && preset !== "link") await apiCall(`/collections/${id}/link`, { method: "DELETE" });
        if (preset === "public") return fail(await apiCall(`/collections/${id}/grants`, { method: "POST", json: { principal_kind: "public", role: "view" } }));
        if (preset === "friends") return fail(await apiCall(`/collections/${id}/grants`, { method: "POST", json: { principal_kind: "friends", role: "view" } }));
        if (preset === "link") return fail(await apiCall(`/collections/${id}/link`, { method: "POST", json: { regenerate: false, role: "view" } }));
        return null;
      }
      case "remove": {
        const list = ids();
        if (list.length === 1) return fail(await apiCall(`/collections/${id}/items/${list[0]}`, { method: "DELETE" }));
        return fail(await apiCall(`/collections/${id}/items/remove`, { method: "POST", json: { item_ids: list } }));
      }
      case "move_to":
        return fail(await apiCall(`/collections/${id}/items/move`, { method: "POST", json: { item_ids: ids(), to: String(form.get("to")) } }));
      case "add_to": {
        const entityIds = form.getAll("entity_id").map(String);
        return fail(await apiCall(`/collections/${String(form.get("to"))}/items`, { method: "POST", json: { items: entityIds.map((entity_id) => ({ entity_id })) } }));
      }
      case "replace": {
        // A thing edited in its renderer: the draft becomes a new entity in the item's place (plans/13, Edit).
        const entity = { media_type: String(form.get("media_type")), subtype: String(form.get("subtype") ?? "") || undefined, body: String(form.get("body") ?? ""), title: String(form.get("title") ?? "") || undefined };
        const res = await apiCall<Item>(`/collections/${id}/items/${form.get("item_id")}/entity`, { method: "PUT", json: { entity } });
        if (res.ok && form.get("return_to")) return { redirect: `${form.get("return_to")}${thingSegment(res.data.entity)}` };
        return fail(res);
      }
      case "note":
        return fail(await apiCall(`/collections/${id}/items/${form.get("item_id")}`, { method: "PATCH", json: { note: String(form.get("note") ?? "").trim() || null } }));
      case "image": {
        // The item's own picture (plans/38); empty, or "Use the shared picture", puts the thing's back.
        let image = String(form.get("image") ?? "").trim();
        if (image && !/^[a-z][a-z0-9+.-]*:/i.test(image)) image = `https://${image}`;
        return fail(await apiCall(`/collections/${id}/items/${form.get("item_id")}`, { method: "PATCH", json: { image: form.get("clear") === "1" || !image ? null : image } }));
      }
      case "item_link":
        // The link whose picture is the item's in this collection (plans/65); empty goes back to the thing's.
        return fail(await apiCall(`/collections/${id}/items/${form.get("item_id")}`, { method: "PATCH", json: { link: String(form.get("url") ?? "") || null } }));
      case "source": {
        // A link typed without its scheme gets https; both fields empty, or Remove, clears the source (plans/37).
        const name = String(form.get("source_name") ?? "").trim();
        let url = String(form.get("source_url") ?? "").trim();
        if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
        // A name that is a handle ("@sam") credits that person instead.
        const handle = /^@[a-z0-9][a-z0-9_-]*$/i.test(name) ? name.slice(1) : null;
        const source = form.get("clear") === "1" || (!name && !url) ? null : { name: handle ? null : name || null, url: url || null, ...(handle ? { person: handle } : {}) };
        return fail(await apiCall(`/collections/${id}/items/${form.get("item_id")}`, { method: "PATCH", json: { source } }));
      }
      case "metadata": {
        // One JSON object, replacing the item's metadata (plans/72); empty clears it. The editor checks it parses.
        let metadata: unknown;
        try {
          const text = String(form.get("metadata") ?? "").trim();
          metadata = text ? JSON.parse(text) : null;
        } catch {
          return { error: "Metadata isn't JSON" };
        }
        return fail(await apiCall(`/collections/${id}/items/${form.get("item_id")}`, { method: "PATCH", json: { metadata } }));
      }
      case "tags": {
        // Comma-separated, as typed; the API normalizes them, so a space inside a tag becomes a hyphen (plans/20).
        const tags = String(form.get("tags") ?? "").split(/[,\n]/).map((t) => t.trim()).filter(Boolean);
        return fail(await apiCall(`/collections/${id}/items/${form.get("item_id")}`, { method: "PATCH", json: { tags } }));
      }
      case "reorder": {
        const after = form.get("after");
        // With a section, first in it (plans/30); the anchor's section otherwise.
        const section = form.has("section") ? String(form.get("section") ?? "") || null : undefined;
        return fail(await apiCall(`/collections/${id}/reorder`, { method: "POST", json: { item_id: form.get("item_id"), after: after === "" || after === null ? null : after, ...(section !== undefined ? { section } : {}) } }));
      }
      case "section":
        // The item to the end of a section (plans/30); empty is the default.
        return fail(await apiCall(`/collections/${id}/items/${form.get("item_id")}`, { method: "PATCH", json: { section: String(form.get("section") ?? "") || null } }));
      case "follow":
        return fail(await apiCall(`/collections/${id}/follow`, { method: form.get("on") === "1" ? "PUT" : "DELETE" }));
      case "duplicate": {
        const res = await apiCall<Collection>(`/collections/${id}/duplicate`, { method: "POST", json: {} });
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
        // Hand order is the absence of a saved order.
        const order = String(form.get("default_sort") ?? "");
        if (form.has("default_sort")) json.default_sort = order && order !== "position" ? order : null;
        // The sections as JSON (plans/30), and where a removed section's things go.
        if (form.has("sections")) json.sections = JSON.parse(String(form.get("sections") ?? "[]"));
        if (form.has("remove_section")) json.remove_section = JSON.parse(String(form.get("remove_section") ?? "{}"));
        if (form.has("type")) {
          // Empty returns the collection to inference from its items (plans/15).
          const type = typeFromKey(String(form.get("type") ?? ""));
          json.item_type = type?.media_type ?? null;
          json.item_subtype = type?.subtype ?? null;
        }
        if (form.has("rank_tier")) json.rank_tier = String(form.get("rank_tier") ?? "") || null;
        // "Use mosaic" in the collection's settings clears a chosen cover (plans/51).
        if (form.has("use_mosaic")) json.cover_entity_id = null;
        if (form.has("display_fields")) {
          // Each display field left at the type's default stays unset; none set clears the override (plans/20).
          const display: Record<string, unknown> = {};
          for (const k of ["preview", "align", "caption", "ratio", "size", "pane", "surface"]) {
            const v = String(form.get(`display_${k}`) ?? "");
            if (v) display[k] = v;
          }
          const frame = String(form.get("display_frame") ?? "");
          if (frame) display.frame = frame === "on";
          json.display = Object.keys(display).length ? display : null;
        }
        const res = await apiCall<Collection>(`/collections/${id}`, { method: "PATCH", json });
        if (res.ok && slug && res.data.slug !== form.get("was_slug")) return { redirect: collectionPath(res.data) };
        return fail(res);
      }
      case "delete": {
        const res = await apiCall(`/collections/${id}`, { method: "DELETE" });
        if (res.ok) return { redirect: "/" };
        return fail(res);
      }
      default:
        return { error: "Unknown action" };
    }
  });

/** A new collection from the New page's form. */
export const createCollection = createServerFn({ method: "POST" })
  .validator((form: FormData) => form)
  .handler(async ({ data: form }): Promise<WriteResult> => {
    const kind = String(form.get("kind") ?? "list");
    const body: Record<string, unknown> = { title: String(form.get("title") ?? "").trim(), kind, visibility: String(form.get("visibility") ?? "private") };
    const description = String(form.get("description") ?? "").trim();
    if (description) body.description = description;
    const type = typeFromKey(String(form.get("type") ?? ""));
    if (type) {
      body.item_type = type.media_type;
      if (type.subtype) body.item_subtype = type.subtype;
    }
    if (kind === "ranked") {
      body.item_type ??= "application/ld+json";
      const category = String(form.get("category") ?? "").trim();
      if (category) body.category = category;
    }
    const res = await apiCall<Collection>("/collections", { method: "POST", json: body });
    if (!res.ok) return { error: errorOf(res, "Could not create the collection") };
    // The first collection's line (#127) has been seen once it is made.
    if (form.get("first_collection") === "1") await apiCall("/me/seen", { method: "POST", json: { line: "first_collection" } });
    return { redirect: collectionPath(res.data) };
  });
