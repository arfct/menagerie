import { env, runInDurableObject } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { CollectionCoordinator } from "../src/collections/coordinator";
import { call, makePerson } from "./helpers";

describe("CollectionCoordinator", () => {
  it("accepts a WebSocket and fans out notices when the API records activity", async () => {
    const a = await makePerson("live");
    const c = (await call("POST", "/collections", { headers: a.headers, body: { title: "Live list" } })).json as { id: string };
    const id = env.COORDINATOR!.idFromName(c.id);
    const stub = env.COORDINATOR!.get(id);
    const res = await stub.fetch("https://coordinator/connect", { headers: { upgrade: "websocket" } });
    expect(res.status).toBe(101);
    const ws = res.webSocket!;
    ws.accept();
    const messages: string[] = [];
    ws.addEventListener("message", (e: MessageEvent) => messages.push(String(e.data)));
    await runInDurableObject(stub, async (instance: CollectionCoordinator, state) => {
      expect(instance).toBeInstanceOf(CollectionCoordinator);
      expect(state.getWebSockets().length).toBe(1);
    });
    // A write through the API pushes a seq to the live viewer.
    const renamed = await call("PATCH", `/collections/${c.id}`, { headers: a.headers, body: { title: "Live list, renamed" } });
    expect(renamed.status).toBe(200);
    const deadline = Date.now() + 2000;
    while (messages.length === 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
    expect(messages.length).toBeGreaterThan(0);
    expect(JSON.parse(messages[0]!)).toMatchObject({ seq: expect.any(Number) });
    ws.send("ping");
    const pongDeadline = Date.now() + 1000;
    while (!messages.includes("pong") && Date.now() < pongDeadline) await new Promise((r) => setTimeout(r, 20));
    expect(messages).toContain("pong");
    ws.close();
  });

  it("the live route needs view and a WebSocket upgrade", async () => {
    const a = await makePerson("live");
    const b = await makePerson("other");
    const c = (await call("POST", "/collections", { headers: a.headers, body: { title: "Private live" } })).json as { id: string };
    expect((await call("GET", `/collections/${c.id}/live`, { headers: b.headers })).status).toBe(404);
    expect((await call("GET", `/collections/${c.id}/live`, { headers: a.headers })).status).toBe(426);
  });
});
