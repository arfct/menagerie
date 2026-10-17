import { notFound, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { apiCall, errorOf } from "../lib/api.server";
import { worker } from "../lib/cloudflare.server";
import { readCookie } from "../lib/cookies.server";
import type { CollectionSummary, PersonWithRelationship } from "../lib/types";

// /@{handle} (plans/09, Person): the person and the collections of theirs the viewer may see.

async function loadPerson(handleAt: string) {
  if (!handleAt.startsWith("@")) throw notFound();
  const handle = handleAt.slice(1);
  const person = await apiCall<PersonWithRelationship>(`/people/${encodeURIComponent(handle)}`);
  if (person.status === 404) throw notFound();
  if (!person.ok) throw new Error(`Could not load the person (${person.status})`);
  const lists = await apiCall<{ items: CollectionSummary[] }>(`/collections?owner=${encodeURIComponent(person.data.handle)}`);
  return { person: person.data, collections: lists.ok ? lists.data.items : [] };
}

export const getPerson = createServerFn()
  .validator((d: { handleAt: string }) => d)
  .handler(({ data: { handleAt } }) => loadPerson(handleAt));

/**
 * A friend link, which is its owner's profile address with a token
 * (plans/26). Signed in, opening it makes the request and the profile
 * shows it waiting, at its clean address. Signed out, the profile is the
 * landing: who is asking, what friends get, and a way to sign in and come
 * back. A link that no longer works shows the profile and says so.
 */
export const openFriendLink = createServerFn()
  .validator((d: { handleAt: string; token: string }) => d)
  .handler(async ({ data: { handleAt, token } }) => {
    const here = `/${handleAt}?friend=${encodeURIComponent(token)}`;
    if (readCookie(worker().request, "session")) {
      const res = await apiCall<{ kind: string; person?: { handle: string } }>(`/invites/${encodeURIComponent(token)}`, { method: "POST" });
      if (res.ok && res.data.person) throw redirect({ href: `/@${res.data.person.handle}` });
      if (res.status === 401) throw redirect({ href: `/login?next=${encodeURIComponent(here)}` });
      return { ...(await loadPerson(handleAt)), invite: "invalid" as const };
    }
    const peek = await apiCall<{ kind: string; person?: { handle: string } }>(`/invites/${encodeURIComponent(token)}`);
    const profile = await loadPerson(handleAt);
    const valid = peek.ok && peek.data.person?.handle === profile.person.handle;
    return { ...profile, invite: valid ? ("waiting" as const) : ("invalid" as const), next: here };
  });

/** Ask, accept, decline, withdraw, or unfriend (plans/26), and the viewer's friend link. The form carries handle. */
export const personWrite = createServerFn({ method: "POST" })
  .validator((form: FormData) => form)
  .handler(async ({ data: form }): Promise<{ error?: string; url?: string; sent?: "request" | "invite"; to?: string } | null> => {
    const handle = String(form.get("handle") ?? "");
    const intent = String(form.get("intent"));
    const path = `/people/${encodeURIComponent(handle)}`;
    // Asking accepts a request already waiting from them.
    if (intent === "friend") return (await apiCall(`${path}/friend`, { method: "POST", json: {} })).ok ? null : { error: "Could not send the request" };
    // Declining a request, withdrawing one, and ending a friendship are the same call.
    if (intent === "unfriend") return (await apiCall(`${path}/friend`, { method: "DELETE" })).ok ? null : { error: "Could not change that" };
    // By email (plans/44): an address on an account asks that person now; any other gets an invite with its own link.
    if (intent === "invite_friend") {
      const res = await apiCall<{ kind: "request" | "invite"; person?: { handle: string }; invite?: { email: string } }>("/me/friend-invites", { method: "POST", json: { email: String(form.get("email") ?? "").trim() } });
      if (!res.ok) return { error: errorOf(res, "Could not send the invite") ?? "Could not send the invite" };
      return res.data.kind === "request" ? { sent: "request", to: `@${res.data.person!.handle}` } : { sent: "invite", to: res.data.invite!.email };
    }
    if (intent === "withdraw_friend_invite") {
      return (await apiCall(`/me/friend-invites/${encodeURIComponent(String(form.get("invite_id")))}`, { method: "DELETE" })).ok ? null : { error: "Could not withdraw the invite" };
    }
    if (intent === "friend_link") {
      const res = await apiCall<{ url: string }>("/me/friend-link", { method: "POST", json: { regenerate: form.get("regenerate") === "1" } });
      return res.ok ? { url: res.data.url } : { error: "Could not make a friend link" };
    }
    return { error: "Unknown action" };
  });
