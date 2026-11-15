import { redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import type { TypeCount } from "../components/Gallery";
import { apiCall, env, errorOf } from "../lib/api.server";
import type { Activity, CollectionSummary, EmailAddress, Entity, FriendInvite, InvitedBy, Person, Token } from "../lib/types";

// The remaining pages' reads and writes (plans/23): home, search, Following, settings, add, import, the share sheet.

export const getHome = createServerFn().handler(async () => {
  const types = await apiCall<{ types: TypeCount[] }>("/me/types");
  if (types.status === 401) return { signedIn: false as const, types: [] as TypeCount[] };
  return { signedIn: true as const, types: types.ok ? types.data.types : [] };
});

export type SearchHit = { entity: Entity; note: string | null; collection_id: string };
export type SearchSection = { type: string; total: number; next: string | null; items: SearchHit[] };
type SearchAnswer = { collections: { items: CollectionSummary[]; total: number; next: string | null } | null; sections: SearchSection[] };

/**
 * Search (issue #120): the API's sections of what the viewer keeps, plus
 * people. `within` narrows to one section (a type key, collections, or
 * people), a page at a time from `cursor`.
 */
export const search = createServerFn()
  .validator((d: { q: string; within?: string; cursor?: string }) => d)
  .handler(async ({ data }) => {
    const q = data.q.trim();
    const within = data.within && /^[a-z][a-z0-9-]{0,39}$/.test(data.within) ? data.within : undefined;
    const me = await apiCall("/me");
    if (!me.ok) throw redirect({ href: `/login?next=${encodeURIComponent(`/search?q=${q}`)}` });
    const none = { q, within, collections: null as SearchAnswer["collections"], sections: [] as SearchSection[], people: [] as Person[] };
    if (!q) return none;
    const params = new URLSearchParams({ q });
    if (within && within !== "people") params.set("in", within);
    if (within && data.cursor) params.set("cursor", data.cursor);
    const [found, people] = await Promise.all([
      within === "people" ? Promise.resolve(null) : apiCall<SearchAnswer>(`/search?${params}`),
      within && within !== "people" ? Promise.resolve(null) : apiCall<{ items: Person[] }>(`/people?q=${encodeURIComponent(q)}`),
    ]);
    return {
      ...none,
      collections: found?.ok ? found.data.collections : null,
      sections: found?.ok ? found.data.sections : [],
      people: people?.ok ? people.data.items : [],
    };
  });

export const getFeed = createServerFn().handler(async () => {
  const res = await apiCall<{ items: Activity[] }>("/me/feed");
  if (res.status === 401) throw redirect({ href: "/login?next=/friends" });
  return { items: res.ok ? res.data.items : [] };
});

/** Friends (plans/24): the people, the requests, what they share and you follow, and what they have been doing. */
/** Sharing (plans/48); `activity` asks for the feed, which only the Shared with you tab shows. */
export const getFriendsPage = createServerFn()
  .validator((data: { activity?: boolean } | undefined) => ({ activity: Boolean(data?.activity) }))
  .handler(async ({ data }) => {
  const [friends, feed, shared, followed, invites, known, mine] = await Promise.all([
    apiCall<{ friends: (Person & { mutual: boolean })[]; shares_with_you: (Person & { added_at: string; new: boolean })[] }>("/me/friends"),
    data.activity ? apiCall<{ items: Activity[] }>("/me/feed") : Promise.resolve(null),
    apiCall<{ items: CollectionSummary[] }>("/collections?shared=true"),
    apiCall<{ items: CollectionSummary[] }>("/collections?followed=true"),
    apiCall<{ invites: FriendInvite[] }>("/me/friend-invites"),
    apiCall<{ people: Person[] }>("/me/known"),
    apiCall<{ items: CollectionSummary[] }>("/collections"),
  ]);
  if (friends.status === 401) throw redirect({ href: "/login?next=/friends" });
  // The first time someone has added the person to their Friends, one line says what adding back means (#127); shown once.
  let firstRequest = false;
  if (friends.ok && friends.data.shares_with_you.length) {
    const me = await apiCall<Person>("/me");
    firstRequest = me.ok && !(me.data.seen ?? []).includes("first_friend_request");
    if (firstRequest) await apiCall("/me/seen", { method: "POST", json: { line: "first_friend_request" } });
  }
  // Looked at: Sharing's count of new adds clears (plans/48). The flags above are from before.
  if (friends.ok && friends.data.shares_with_you.some((p) => p.new)) await apiCall("/me/friends/seen", { method: "POST" });
  // The collections of the people who share with you that you can see, a dozen people at most.
  const sharers = friends.ok ? [...friends.data.friends.filter((p) => p.mutual), ...friends.data.shares_with_you] : [];
  const theirs = await Promise.all(sharers.slice(0, 12).map((p) => apiCall<{ items: CollectionSummary[] }>(`/collections?owner=${encodeURIComponent(p.handle)}`)));
  // What friends keep and share with you and what you follow, freshest first, once each.
  const seen = new Set<string>();
  const collections = [...theirs.flatMap((r) => (r.ok ? r.data.items.filter((c) => c.kind !== "saved") : [])), ...(shared.ok ? shared.data.items : []), ...(followed.ok ? followed.data.items : [])]
    .filter((c) => !seen.has(c.id) && seen.add(c.id))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return {
    friends: friends.ok ? friends.data.friends : [],
    sharesWithYou: friends.ok ? friends.data.shares_with_you : [],
    firstRequest,
    known: known.ok ? known.data.people : [],
    // Yours that someone else can see: your Friends, named people or groups, a link, or everyone; newest change first.
    sharedByYou: mine.ok ? mine.data.items.filter((c) => c.kind !== "saved" && (c.visibility !== "private" || c.shared_with > 0)).sort((a, b) => b.updated_at.localeCompare(a.updated_at)) : [],
    invites: invites.ok ? invites.data.invites : [],
    activity: feed?.ok ? feed.data.items : [],
    collections,
  };
});

export const getSettings = createServerFn().handler(async () => {
  const me = await apiCall<Person>("/me");
  if (!me.ok) throw redirect({ href: "/login?next=/settings" });
  const [tokens, emails] = await Promise.all([apiCall<{ items: Token[] }>("/me/tokens"), apiCall<{ emails: EmailAddress[]; share_emails: boolean }>("/me/emails")]);
  return { me: me.data, tokens: tokens.ok ? tokens.data.items : [], emails: emails.ok ? emails.data.emails : [], shareEmails: emails.ok ? emails.data.share_emails : true, origin: env().PUBLIC_ORIGIN };
});

export const settingsWrite = createServerFn({ method: "POST" })
  .validator((form: FormData) => form)
  .handler(async ({ data: form }): Promise<{ saved?: boolean; secret?: string; name?: string | null; revoked?: boolean; error?: string }> => {
    const intent = String(form.get("intent"));
    if (intent === "profile") {
      const res = await apiCall<Person>("/me", {
        method: "PATCH",
        json: {
          handle: String(form.get("handle") ?? "").trim(),
          display_name: String(form.get("display_name") ?? "").trim(),
          bio: String(form.get("bio") ?? "").trim() || null,
          ...(form.get("marks_visibility") ? { marks_visibility: String(form.get("marks_visibility")) } : {}),
          ...(form.get("default_visibility") ? { default_visibility: String(form.get("default_visibility")) } : {}),
          // A checkbox sends nothing when off; the form marks that it carries one.
          ...(form.get("has_share_emails") ? { share_emails: form.get("share_emails") === "on" } : {}),
        },
      });
      return res.ok ? { saved: true } : { error: errorOf(res, "Could not save") ?? "Could not save" };
    }
    if (intent === "token") {
      const scopes = form.getAll("scopes").map(String);
      const res = await apiCall<Token & { secret: string }>("/me/tokens", { method: "POST", json: { name: String(form.get("name") ?? "token").trim() || "token", scopes: scopes.length ? scopes : ["read"] } });
      return res.ok ? { secret: res.data.secret, name: res.data.name } : { error: errorOf(res, "Could not create the token") ?? "Could not create the token" };
    }
    if (intent === "revoke") {
      const res = await apiCall(`/me/tokens/${encodeURIComponent(String(form.get("id")))}`, { method: "DELETE" });
      return res.ok ? { revoked: true } : { error: "Could not revoke" };
    }
    if (intent === "remove_email") {
      const res = await apiCall(`/me/emails/${encodeURIComponent(String(form.get("email")))}`, { method: "DELETE" });
      return res.ok ? { saved: true } : { error: errorOf(res, "Could not remove that address") ?? "Could not remove that address" };
    }
    if (intent === "delete_account") return { error: "To delete your account, write to support@menagerie.fyi." };
    return { error: "Unknown action" };
  });

/** A path on this site, or home: a welcome page's next never leaves it. */
function samePath(next: string): string {
  return next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : "/";
}

/** /welcome (plans/45): after an invite, who invited the person, the addresses on their account, and where things are. */
export const getWelcomePage = createServerFn()
  .validator((d: { next: string }) => d)
  .handler(async ({ data }) => {
    const next = samePath(data.next);
    const me = await apiCall<Person>("/me");
    if (!me.ok) throw redirect({ href: `/login?next=${encodeURIComponent(`/welcome?next=${encodeURIComponent(next)}`)}` });
    // Headed to someone's friend link (plans/48): welcome says who sent it, with Add to Friends.
    const link = /^\/@([^/?#]+)\?friend=([A-Za-z0-9_-]{8,64})$/.exec(next);
    const [invitedBy, emails, shared, friends, linkPeek] = await Promise.all([
      apiCall<{ people: InvitedBy[] }>("/me/invited-by"),
      apiCall<{ emails: EmailAddress[] }>("/me/emails"),
      apiCall<{ items: CollectionSummary[] }>("/collections?shared=true"),
      apiCall<{ shares_with_you: Person[] }>("/me/friends"),
      link ? apiCall<{ kind: string; person?: { handle: string } }>(`/invites/${encodeURIComponent(link[2]!)}`) : Promise.resolve(null),
    ]);
    const linkOwner = linkPeek?.ok && linkPeek.data.person?.handle ? await apiCall<InvitedBy>(`/people/${encodeURIComponent(linkPeek.data.person.handle)}`) : null;
    return {
      me: me.data,
      next,
      invitedBy: invitedBy.ok ? invitedBy.data.people : [],
      emails: emails.ok ? emails.data.emails : [],
      // Somewhere to go (plans/45): what's already shared with them, and who shares with them.
      shared: shared.ok ? shared.data.items.filter((c) => c.kind !== "saved").slice(0, 6) : [],
      sharers: friends.ok ? friends.data.shares_with_you.slice(0, 6) : [],
      linkFrom: linkOwner?.ok ? linkOwner.data : null,
    };
  });

export const welcomeWrite = createServerFn({ method: "POST" })
  .validator((form: FormData) => form)
  .handler(async ({ data: form }): Promise<{ error?: string; redirect?: string; removed?: boolean; saved?: boolean }> => {
    const intent = String(form.get("intent"));
    if (intent === "handle") {
      const res = await apiCall<Person>("/me", { method: "PATCH", json: { handle: String(form.get("handle") ?? "").trim() } });
      return res.ok ? { saved: true } : { error: errorOf(res, "Could not change the handle") ?? "Could not change the handle" };
    }
    if (intent === "default_visibility") {
      const res = await apiCall<Person>("/me", { method: "PATCH", json: { default_visibility: String(form.get("default_visibility")) } });
      return res.ok ? { saved: true } : { error: errorOf(res, "Could not save that") ?? "Could not save that" };
    }
    if (intent === "remove_email") {
      const res = await apiCall(`/me/emails/${encodeURIComponent(String(form.get("email")))}`, { method: "DELETE" });
      return res.ok ? { removed: true } : { error: errorOf(res, "Could not remove that address") ?? "Could not remove that address" };
    }
    if (intent === "continue") {
      // A checked inviter is added to the person's Friends, at once (plans/45, plans/48).
      for (const handle of form.getAll("friend").map(String)) await apiCall(`/people/${encodeURIComponent(handle)}/friend`, { method: "POST", json: {} });
      return { redirect: samePath(String(form.get("next") ?? "/")) };
    }
    return { error: "Unknown action" };
  });

/** /add: signed in, with Saved and the person's collections to choose from. */
export const getAddPage = createServerFn()
  .validator((d: { next: string }) => d)
  .handler(async ({ data }) => {
    const me = await apiCall("/me");
    if (!me.ok) throw redirect({ href: `/login?next=${encodeURIComponent(data.next)}` });
    const [saved, mine] = await Promise.all([apiCall<CollectionSummary>("/me/saved?limit=0"), apiCall<{ items: CollectionSummary[] }>("/collections")]);
    return { collections: [...(saved.ok ? [saved.data] : []), ...(mine.ok ? mine.data.items : [])] };
  });

/** /new: signed in only. */
export const getNewPage = createServerFn().handler(async () => {
  const me = await apiCall<Person & { default_visibility?: "private" | "friends" }>("/me");
  if (!me.ok) throw redirect({ href: "/login?next=/new" });
  // Who sees it starts from the person's own choice in Settings (plans/48); the first collection carries one line (#127).
  return { defaultVisibility: me.data.default_visibility ?? "private", firstCollection: !(me.data.seen ?? []).includes("first_collection") };
});

/** /import: whoever is here, with the collections they can add to. */
export const getImportPage = createServerFn().handler(async () => {
  const me = await apiCall("/me");
  const mine = me.ok ? await apiCall<{ items: CollectionSummary[] }>("/collections") : null;
  return { signedIn: me.ok, collections: mine?.ok ? mine.data.items.filter((c) => c.role === "admin" || c.role === "edit") : [] };
});

/** /share (plans/16): the share sheet's host hands over a token; until then the page may be signed out. */
export const getSharePage = createServerFn().handler(async () => {
  const me = await apiCall("/me");
  const origin = env().PUBLIC_ORIGIN;
  if (!me.ok) return { signedIn: false as const, collections: [] as CollectionSummary[], origin };
  const [saved, mine] = await Promise.all([apiCall<CollectionSummary>("/me/saved?limit=0"), apiCall<{ items: CollectionSummary[] }>("/collections")]);
  return { signedIn: true as const, collections: [...(saved.ok ? [saved.data] : []), ...(mine.ok ? mine.data.items : [])], origin };
});

/** /unsubscribe/{token}: whether the link is valid and already used. Opening it changes nothing. */
export const getUnsubscribePage = createServerFn()
  .validator((d: { token: string }) => d)
  .handler(async ({ data }) => {
    const res = await apiCall<{ unsubscribed: boolean }>(`/unsubscribe/${encodeURIComponent(data.token)}`);
    return res.ok ? { valid: true, unsubscribed: res.data.unsubscribed } : { valid: false, unsubscribed: false };
  });

/** The unsubscribe page's button: stops invite and share emails to the link's address. */
export const unsubscribeWrite = createServerFn({ method: "POST" })
  .validator((form: FormData) => form)
  .handler(async ({ data: form }): Promise<{ done?: boolean; error?: string }> => {
    const res = await apiCall(`/unsubscribe/${encodeURIComponent(String(form.get("token") ?? ""))}`, { method: "POST" });
    return res.ok ? { done: true } : { error: errorOf(res, "Could not unsubscribe") ?? "Could not unsubscribe" };
  });
