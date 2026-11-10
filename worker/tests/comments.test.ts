import { describe, expect, it } from "vitest";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Comments and likes (plans/22): threads one level deep on items and on
// collections, edits within a window, tombstones, and counts.

async function setup() {
  const a = await makePerson("owner");
  const b = await makePerson("reader", "read write:collections write:social");
  const c = await call("POST", "/collections", { headers: a.headers, body: { title: "Shelf" } });
  const collectionId = c.json.id as string;
  const e = await call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "Book", body: JSON.stringify({ name: "Tigana" }), title: "Tigana" } });
  const added = await call("POST", `/collections/${collectionId}/items`, { headers: a.headers, body: { items: [{ entity_id: e.json.id }] } });
  const itemId = (added.json.added as Json[])[0]!.id as string;
  await call("POST", `/collections/${collectionId}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "comment" } });
  return { a, b, collectionId, itemId };
}

describe("comments", () => {
  it("threads one level deep, with a reply to a reply joining the thread", async () => {
    const { a, b, collectionId, itemId } = await setup();
    const first = await call("POST", "/comments", { headers: b.headers, body: { target_kind: "item", target_id: itemId, body: "Go before six." } });
    expect(first.status).toBe(201);
    expect(first.json).toMatchObject({ body: "Go before six.", parent_id: null, reply_to: null, likes: 0, liked: false, deleted: false });
    const reply = await call("POST", "/comments", { headers: a.headers, body: { target_kind: "item", target_id: itemId, body: "Noted.", parent_id: first.json.id } });
    expect(reply.json).toMatchObject({ parent_id: first.json.id, reply_to: null });
    const deeper = await call("POST", "/comments", { headers: b.headers, body: { target_kind: "item", target_id: itemId, body: "Thanks.", parent_id: reply.json.id } });
    expect(deeper.status).toBe(201);
    expect(deeper.json).toMatchObject({ parent_id: first.json.id, reply_to: reply.json.id });

    const onCollection = await call("POST", "/comments", { headers: b.headers, body: { target_kind: "collection", target_id: collectionId, body: "Great list." } });
    expect(onCollection.status).toBe(201);

    const threads = await call("GET", `/collections/${collectionId}/comments`, { headers: a.headers });
    expect(threads.status).toBe(200);
    expect((threads.json.collection as Json[]).map((x) => x.body)).toEqual(["Great list."]);
    expect(((threads.json.items as Record<string, Json[]>)[itemId] ?? []).map((x) => x.body)).toEqual(["Go before six.", "Noted.", "Thanks."]);
    const one = await call("GET", `/collections/${collectionId}/comments?item_id=${itemId}`, { headers: b.headers });
    expect(one.json.collection).toEqual([]);
    expect(((one.json.items as Record<string, Json[]>)[itemId] ?? []).length).toBe(3);

    // Counts ride on the item and the collection.
    const page = await call("GET", `/collections/${collectionId}`, { headers: a.headers });
    expect((page.json.items as Json[])[0]).toMatchObject({ comment_count: 3, likes: 0, liked: false });
    expect(page.json.comment_count).toBe(4);
    const activity = await call("GET", `/collections/${collectionId}/activity`, { headers: a.headers });
    expect((activity.json.items as Json[]).filter((x) => x.verb === "commented").length).toBe(4);
  });

  it("needs the comment role, edits within the window, and tombstones a comment with replies", async () => {
    const { a, b, collectionId, itemId } = await setup();
    const viewer = await makePerson("viewer", "read write:social");
    await call("POST", `/collections/${collectionId}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: viewer.handle, role: "view" } });
    expect((await call("POST", "/comments", { headers: viewer.headers, body: { target_kind: "item", target_id: itemId, body: "Hi" } })).status).toBe(403);
    expect((await call("GET", `/collections/${collectionId}/comments`, { headers: viewer.headers })).status).toBe(200);

    const first = await call("POST", "/comments", { headers: b.headers, body: { target_kind: "item", target_id: itemId, body: "Typo hear." } });
    const edited = await call("PATCH", `/comments/${first.json.id}`, { headers: b.headers, body: { body: "Typo here." } });
    expect(edited.status).toBe(200);
    expect(edited.json.body).toBe("Typo here.");
    expect(edited.json.edited_at).toBeTruthy();
    expect((await call("PATCH", `/comments/${first.json.id}`, { headers: a.headers, body: { body: "Mine now" } })).status).toBe(403);

    const reply = await call("POST", "/comments", { headers: a.headers, body: { target_kind: "item", target_id: itemId, body: "Seen.", parent_id: first.json.id } });
    expect((await call("DELETE", `/comments/${first.json.id}`, { headers: b.headers })).status).toBe(204);
    const threads = await call("GET", `/collections/${collectionId}/comments?item_id=${itemId}`, { headers: a.headers });
    const thread = (threads.json.items as Record<string, Json[]>)[itemId]!;
    expect(thread.map((x) => [x.deleted, x.body])).toEqual([[true, ""], [false, "Seen."]]);
    expect(thread[0]!.author).toBeNull();
    // The admin removes the reply, which has no replies of its own, so it goes.
    expect((await call("DELETE", `/comments/${reply.json.id}`, { headers: a.headers })).status).toBe(204);
    const after = await call("GET", `/collections/${collectionId}/comments?item_id=${itemId}`, { headers: a.headers });
    expect(((after.json.items as Record<string, Json[]>)[itemId] ?? []).map((x) => x.deleted)).toEqual([true]);
  });

  it("likes items and comments once per person", async () => {
    const { a, b, collectionId, itemId } = await setup();
    expect((await call("PUT", `/collections/${collectionId}/items/${itemId}/like`, { headers: b.headers })).status).toBe(204);
    expect((await call("PUT", `/collections/${collectionId}/items/${itemId}/like`, { headers: b.headers })).status).toBe(204);
    expect((await call("PUT", `/collections/${collectionId}/items/${itemId}/like`, { headers: a.headers })).status).toBe(204);
    let page = await call("GET", `/collections/${collectionId}`, { headers: b.headers });
    expect((page.json.items as Json[])[0]).toMatchObject({ likes: 2, liked: true });
    expect((await call("DELETE", `/collections/${collectionId}/items/${itemId}/like`, { headers: b.headers })).status).toBe(204);
    page = await call("GET", `/collections/${collectionId}`, { headers: b.headers });
    expect((page.json.items as Json[])[0]).toMatchObject({ likes: 1, liked: false });

    const comment = await call("POST", "/comments", { headers: a.headers, body: { target_kind: "item", target_id: itemId, body: "Yes." } });
    expect((await call("PUT", `/comments/${comment.json.id}/like`, { headers: b.headers })).status).toBe(204);
    const threads = await call("GET", `/collections/${collectionId}/comments?item_id=${itemId}`, { headers: b.headers });
    expect((threads.json.items as Record<string, Json[]>)[itemId]![0]).toMatchObject({ likes: 1, liked: true });
    const activity = await call("GET", `/collections/${collectionId}/activity`, { headers: a.headers });
    expect((activity.json.items as Json[]).filter((x) => x.verb === "liked").length).toBe(3);
  });

  it("reads a page of more than a hundred items, their counts in lists under D1's cap", async () => {
    const { a, collectionId } = await setup();
    // One add_items call makes and adds all 120: a request each took long enough to time out under a full parallel run.
    const added = await call("POST", `/collections/${collectionId}/items`, {
      headers: a.headers,
      body: { items: Array.from({ length: 120 }, (_, i) => ({ entity: { media_type: LD_JSON, subtype: "Contact", body: JSON.stringify({ name: `Person ${i}` }), title: `Person ${i}` }, tags: ["cast"] })) },
    });
    expect(added.status).toBe(200);
    expect(added.json.added as Json[]).toHaveLength(120);
    const page = await call("GET", `/collections/${collectionId}`, { headers: a.headers });
    expect(page.status).toBe(200);
    expect((page.json.items as Json[]).length).toBe(100);
    const tagged = await call("GET", `/collections/${collectionId}?tag=cast`, { headers: a.headers });
    expect(tagged.status).toBe(200);
    expect((tagged.json.items as Json[]).length).toBe(100);
    const removed = await call("POST", `/collections/${collectionId}/items/remove`, { headers: a.headers, body: { item_ids: (added.json.added as Json[]).map((x) => x.id as string) } });
    expect(removed.status).toBe(200);
  });
});
