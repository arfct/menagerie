import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { apiCall, env } from "../lib/api.server";
import type { Collection, CollectionSummary, Entity, Item, Status } from "../lib/types";

// A thing on its own, and the writes its page makes (plans/10, URLs).

export const getEntity = createServerFn()
  .validator((d: { id: string }) => d)
  .handler(async ({ data: { id } }) => {
    // One parallel round: the entity, the viewer's status (401 when signed out), and where they can add it.
    const [res, mine, own] = await Promise.all([
      apiCall<Entity>(`/entities/${id}`),
      apiCall<{ status: Status | null }>(`/entities/${id}/status`),
      apiCall<{ items: CollectionSummary[] }>("/collections"),
    ]);
    if (res.status === 404) throw notFound();
    if (!res.ok) throw new Error(`Could not load the thing (${res.status})`);
    return { entity: res.data, status: mine.ok ? mine.data.status : null, collections: own.ok ? own.data.items : [], signedIn: mine.status !== 401, linkExport: `${env().PUBLIC_ORIGIN}/api/entities/${id}/export?format=link` };
  });

/** An item opened by address when its list is not on screen: the entity and the viewer's status. */
export const getItem = createServerFn()
  .validator((d: { id: string }) => d)
  .handler(async ({ data: { id } }) => {
    const [res, mine] = await Promise.all([apiCall<Entity>(`/entities/${id}`), apiCall<{ status: Status | null }>(`/entities/${id}/status`)]);
    if (res.status === 404) throw notFound();
    if (!res.ok) throw new Error(`Could not load the thing (${res.status})`);
    return { entity: res.data, status: mine.ok ? mine.data.status : null };
  });

/** Status and add-to-collection, from the entity page and the item dialog. The form carries entity_id. */
export const entityWrite = createServerFn({ method: "POST" })
  .validator((form: FormData) => form)
  .handler(async ({ data: form }): Promise<{ message?: string; error?: string | null; redirect?: string } | null> => {
    const id = String(form.get("entity_id") ?? "");
    const intent = String(form.get("intent"));
    if (intent === "status") {
      const status = String(form.get("status") ?? "");
      const res = await apiCall(`/entities/${id}/status`, { method: "PUT", json: { status: status || null } });
      return res.ok ? null : { error: "Could not save status" };
    }
    if (intent === "add") {
      let collectionId = String(form.get("collection_id") ?? "");
      if (collectionId === "__new__") {
        const created = await apiCall<Collection>("/collections", { method: "POST", json: { title: "New collection", visibility: "private" } });
        if (!created.ok) return { error: "Could not create a collection" };
        collectionId = created.data.id;
      }
      const res = await apiCall<{ added: Item[]; skipped: string[] }>(`/collections/${collectionId}/items`, { method: "POST", json: { items: [{ entity_id: id }] } });
      if (!res.ok) return { error: "Could not add" };
      if (collectionId !== form.get("collection_id")) return { redirect: `/c/${collectionId}` };
      return { message: res.data.added.length ? "Added" : "Already in that collection" };
    }
    return { error: "Unknown action" };
  });
