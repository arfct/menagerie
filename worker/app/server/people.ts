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

/** Follow, unfollow, and friend request. The form carries handle. */
export const personWrite = createServerFn({ method: "POST" })
  .validator((form: FormData) => form)
  .handler(async ({ data: form }): Promise<{ error?: string } | null> => {
    const handle = String(form.get("handle") ?? "");
    const intent = String(form.get("intent"));
    const path = `/people/${encodeURIComponent(handle)}`;
    if (intent === "follow") return (await apiCall(`${path}/follow`, { method: "PUT" })).ok ? null : { error: "Could not follow" };
    if (intent === "unfollow") return (await apiCall(`${path}/follow`, { method: "DELETE" })).ok ? null : { error: "Could not unfollow" };
    if (intent === "friend") return (await apiCall(`${path}/friend`, { method: "POST", json: {} })).ok ? null : { error: "Could not send the request" };
    return { error: "Unknown action" };
  });
