import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { call, makePerson } from "./helpers";

// Report from the item menu (plans/10): an item is reported by its id, and
// only by someone who can see its collection.

describe("reports", () => {
  it("records a report on an item its reporter can see, and hides one they cannot", async () => {
    const owner = await makePerson("report-owner");
    const stranger = await makePerson("report-stranger");
    const col = await call("POST", "/collections", { headers: owner.headers, body: { title: "Reportable" } });
    const add = await call("POST", `/collections/${col.json.id}/items`, { headers: owner.headers, body: { items: [{ entity: { media_type: "text/plain", body: "something to report", title: "A note" } }] } });
    const itemId = (add.json.results as { item_id: string }[])[0]!.item_id;

    const hidden = await call("POST", "/reports", { headers: stranger.headers, body: { target_kind: "item", target_id: itemId, reason: "spam" } });
    expect(hidden.status).toBe(404);
    const missing = await call("POST", "/reports", { headers: owner.headers, body: { target_kind: "item", target_id: "01HZZZZZZZZZZZZZZZZZZZZZZZ", reason: "spam" } });
    expect(missing.status).toBe(404);

    const ok = await call("POST", "/reports", { headers: owner.headers, body: { target_kind: "item", target_id: itemId, reason: "spam" } });
    expect(ok.status).toBe(202);
    const row = await env.DB.prepare("SELECT target_kind, reason FROM report WHERE target_id = ?").bind(itemId).first<{ target_kind: string; reason: string }>();
    expect(row).toEqual({ target_kind: "relation", reason: "spam" });
  });
});
