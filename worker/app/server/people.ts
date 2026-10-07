import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { apiCall } from "../lib/api.server";
import type { CollectionSummary, PersonWithRelationship } from "../lib/types";

// /@{handle} (plans/09, Person): the person and the collections of theirs the viewer may see.

export const getPerson = createServerFn()
  .validator((d: { handleAt: string }) => d)
  .handler(async ({ data: { handleAt } }) => {
    if (!handleAt.startsWith("@")) throw notFound();
    const handle = handleAt.slice(1);
    const person = await apiCall<PersonWithRelationship>(`/people/${encodeURIComponent(handle)}`);
    if (person.status === 404) throw notFound();
    if (!person.ok) throw new Error(`Could not load the person (${person.status})`);
    const lists = await apiCall<{ items: CollectionSummary[] }>(`/collections?owner=${encodeURIComponent(person.data.handle)}`);
    return { person: person.data, collections: lists.ok ? lists.data.items : [] };
  });

/** Ask, accept, decline, withdraw, or unfriend (plans/26), and the viewer's friend link. The form carries handle. */
export const personWrite = createServerFn({ method: "POST" })
  .validator((form: FormData) => form)
  .handler(async ({ data: form }): Promise<{ error?: string; url?: string } | null> => {
    const handle = String(form.get("handle") ?? "");
    const intent = String(form.get("intent"));
    const path = `/people/${encodeURIComponent(handle)}`;
    // Asking accepts a request already waiting from them.
    if (intent === "friend") return (await apiCall(`${path}/friend`, { method: "POST", json: {} })).ok ? null : { error: "Could not send the request" };
    // Declining a request, withdrawing one, and ending a friendship are the same call.
    if (intent === "unfriend") return (await apiCall(`${path}/friend`, { method: "DELETE" })).ok ? null : { error: "Could not change that" };
    if (intent === "friend_link") {
      const res = await apiCall<{ url: string }>("/me/friend-link", { method: "POST", json: { regenerate: form.get("regenerate") === "1" } });
      return res.ok ? { url: res.data.url } : { error: "Could not make a friend link" };
    }
    return { error: "Unknown action" };
  });
