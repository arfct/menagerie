import { notFound } from "@tanstack/react-router";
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
 * (plans/26, plans/48). Opening it changes nothing: the profile says who
 * sent it, with Add to Friends, the opener's own act. Signed out, the same
 * landing, with a sign-in that comes back to it. A link that no longer
 * works shows the profile and says so.
 */
export const openFriendLink = createServerFn()
  .validator((d: { handleAt: string; token: string }) => d)
  .handler(async ({ data: { handleAt, token } }) => {
    const here = `/${handleAt}?friend=${encodeURIComponent(token)}`;
    const signedIn = Boolean(readCookie(worker().request, "session"));
    const peek = await apiCall<{ kind: string; person?: { handle: string } }>(`/invites/${encodeURIComponent(token)}`);
    const profile = await loadPerson(handleAt);
    const valid = peek.ok && peek.data.person?.handle === profile.person.handle;
    return { ...profile, invite: valid ? (signedIn ? ("open" as const) : ("waiting" as const)) : ("invalid" as const), next: here };
  });

/** Add to Friends or remove (plans/48), add by email, and the viewer's friend link. The form carries handle. */
export const personWrite = createServerFn({ method: "POST" })
  .validator((form: FormData) => form)
  .handler(async ({ data: form }): Promise<{ error?: string; url?: string; sent?: "added" | "invite"; to?: string } | null> => {
    const handle = String(form.get("handle") ?? "");
    const intent = String(form.get("intent"));
    const path = `/people/${encodeURIComponent(handle)}`;
    if (intent === "friend") return (await apiCall(`${path}/friend`, { method: "POST", json: {} })).ok ? null : { error: "Could not add them" };
    // Quiet: they aren't told (plans/48).
    if (intent === "unfriend") return (await apiCall(`${path}/friend`, { method: "DELETE" })).ok ? null : { error: "Could not remove them" };
    // By email (plans/48): an address on an account adds that person now; any other waits until it joins.
    if (intent === "invite_friend") {
      const res = await apiCall<{ kind: "added" | "invite"; person?: { handle: string }; invite?: { email: string } }>("/me/friend-invites", { method: "POST", json: { email: String(form.get("email") ?? "").trim() } });
      if (!res.ok) return { error: errorOf(res, "Could not add that address") ?? "Could not add that address" };
      // An address no account has waits, with nothing sent (plans/48).
      return res.data.kind === "added" ? { sent: "added", to: `@${res.data.person!.handle}` } : { sent: "invite", to: res.data.invite!.email };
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
