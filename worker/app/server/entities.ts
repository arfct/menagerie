import { notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { apiCall, env } from "../lib/api.server";
import { tokenQuery } from "../lib/cookies.server";
import type { Collection, CollectionSummary, Entity, Item, Marks, Person, MarkKind, ShareLinks } from "../lib/types";

/** The viewer's marks on a thing, and friends' they may see (plans/25). */
export type MarksRead = Marks & { friends: { person: Person; kinds: MarkKind[] }[] };

// A thing on its own, and the writes its page makes (plans/10, URLs).

export const getEntity = createServerFn()
  .validator((d: { id: string }) => d)
  .handler(async ({ data: { id } }) => {
    // One parallel round: the entity, the viewer's marks (401 when signed out), and where they can add it.
    const [res, share, mine, own] = await Promise.all([
      apiCall<Entity>(`/entities/${id}`),
      apiCall<ShareLinks>(`/entities/${id}/share-links`),
      apiCall<MarksRead>(`/entities/${id}/marks`),
      apiCall<{ items: CollectionSummary[] }>("/collections"),
    ]);
    if (res.status === 404) throw notFound();
    if (!res.ok) throw new Error(`Could not load the thing (${res.status})`);
    const { friends, ...marks } = mine.ok ? mine.data : { friends: [] };
    // The public origin (plans/69): the thing's address, which its Share button sends and its preview names.
    return { entity: res.data, origin: env().PUBLIC_ORIGIN, share: share.ok ? share.data : null, marks: mine.ok ? (marks as Marks) : null, friends, collections: own.ok ? own.data.items : [], signedIn: mine.status !== 401, linkExport: `${env().PUBLIC_ORIGIN}/api/entities/${id}/export?format=link` };
  });

/** An item opened by address when its list is not on screen: the entity and the viewer's marks. `token` is the list's link key, when the address carries it. */
export const getItem = createServerFn()
  .validator((d: { id: string; token?: string | null }) => d)
  .handler(async ({ data: { id, token } }) => {
    const [res, mine] = await Promise.all([apiCall<Entity>(`/entities/${id}${tokenQuery(token ?? null)}`), apiCall<MarksRead>(`/entities/${id}/marks`)]);
    if (res.status === 404) throw notFound();
    if (!res.ok) throw new Error(`Could not load the thing (${res.status})`);
    const marks = mine.ok ? (({ friends: _f, ...m }) => m as Marks)(mine.data) : null;
    return { entity: res.data, marks };
  });

/** Marks and add-to-collection, from the entity page and the item dialog. The form carries entity_id. */
export const entityWrite = createServerFn({ method: "POST" })
  .validator((form: FormData) => form)
  .handler(async ({ data: form }): Promise<{ message?: string; error?: string | null; redirect?: string; marks?: Marks } | null> => {
    const id = String(form.get("entity_id") ?? "");
    const intent = String(form.get("intent"));
    if (intent === "marks") {
      // Each field present is "1" to set or "0" to clear (plans/25).
      const json: Record<string, unknown> = {};
      for (const k of ["want", "done", "own", "like", "private"]) if (form.has(k)) json[k] = form.get(k) === "1";
      if (form.get("item_id")) json.item_id = String(form.get("item_id"));
      if (form.get("from_item_id")) json.from_item_id = String(form.get("from_item_id"));
      const res = await apiCall<Marks>(`/entities/${id}/marks`, { method: "PUT", json });
      return res.ok ? { marks: res.data } : { error: "Could not save that" };
    }
    if (intent === "add") {
      let collectionId = String(form.get("collection_id") ?? "");
      if (collectionId === "__new__") {
        const created = await apiCall<Collection>("/collections", { method: "POST", json: { title: "New collection", visibility: "private" } });
        if (!created.ok) return { error: "Could not create a collection" };
        collectionId = created.data.id;
      }
      const from = String(form.get("from_item_id") ?? "");
      const res = await apiCall<{ added: Item[]; skipped: string[] }>(`/collections/${collectionId}/items`, { method: "POST", json: { items: [{ entity_id: id, ...(from ? { from_item_id: from } : {}) }] } });
      if (!res.ok) return { error: "Could not add" };
      if (collectionId !== form.get("collection_id")) return { redirect: `/c/${collectionId}` };
      return { message: res.data.added.length ? "Added" : "Already in that collection" };
    }
    if (intent === "add_anchor") {
      // A link that defines the thing (plans/50): the API keeps it in its canonical form and reads its preview.
      const res = await apiCall<{ message?: string }>(`/entities/${id}/anchors`, { method: "POST", json: { url: String(form.get("url") ?? "").trim() } });
      return res.ok ? { message: "Added" } : { error: (res.data as { message?: string } | null)?.message ?? "Could not add that link" };
    }
    if (intent === "remove_anchor") {
      const res = await apiCall(`/entities/${id}/anchors?url=${encodeURIComponent(String(form.get("url") ?? ""))}`, { method: "DELETE" });
      return res.ok ? { message: "Removed" } : { error: "Could not remove that link" };
    }
    return { error: "Unknown action" };
  });
