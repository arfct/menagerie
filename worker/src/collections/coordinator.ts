import { DurableObject } from "cloudflare:workers";

// CollectionCoordinator (plans/02, Durable Objects): one object per
// collection that has live viewers. It holds WebSocket connections with the
// hibernation API and fans out {seq} when the API records activity. It
// keeps no data of record; D1 has everything.
//
// Dormant since 2026-10-18: live updates don't use Durable Objects for now,
// so nothing connects to it or notifies it. The class stays exported and
// bound only because removing a deployed class takes a one-way
// deleted_classes migration; pages refresh when they're refocused instead.

export class CollectionCoordinator extends DurableObject {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/connect") {
      if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("Expected WebSocket", { status: 426 });
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    if (url.pathname === "/notify" && request.method === "POST") {
      const body = await request.text();
      let n = 0;
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.send(body);
          n++;
        } catch {
          /* closed */
        }
      }
      return Response.json({ delivered: n });
    }
    if (url.pathname === "/count") return Response.json({ connections: this.ctx.getWebSockets().length });
    return new Response("Not found", { status: 404 });
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (message === "ping") ws.send("pong");
  }

  webSocketClose(ws: WebSocket) {
    try {
      ws.close();
    } catch {
      /* already closed */
    }
  }
}
