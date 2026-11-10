import { Hono } from "hono";
import { guideHtml } from "@arfct/agent-connection";
import { product, SUMMARY } from "../agents/product";
import type { Env } from "../../workers/env";
import { authenticate, type Viewer } from "../auth/viewer";
import { bearerChallenge } from "../oauth/server";
import { hit, LIMITS } from "../auth/ratelimit";
import { listenStream, resolveSubscriptions, type ListenOptions } from "./listen";
import { promptMessages, prompts } from "./prompts";
import { ERR, fail, isRequest, negotiate, ok, PROTOCOL_LATEST, type JsonRpcRequest, type JsonRpcResponse } from "./protocol";
import { listResources, readResource, templates } from "./resources";
import { describeTool, dispatch, needsConfirmation, requestStateFor, requestStateValid, toolByName, tools } from "./tools";

// The MCP server: Streamable HTTP at /mcp, stateless, bearer auth. Each POST
// carries one JSON-RPC message or a batch; the response is JSON, or an SSE
// stream for subscriptions/listen. Unauthenticated requests get 401 with the
// RFC 9728 pointer the 2026-07-28 authorization spec requires.

export interface McpOptions {
  listen?: ListenOptions;
}

// What a host shows for the connected app: `title` where it reads one (MCP 2025-06-18), `name` otherwise.
const SERVER_INFO = { name: "menagerie", title: "Menagerie", version: "0.1.0" };

export function mcpApp(opts: McpOptions = {}) {
  const app = new Hono<{ Bindings: Env }>();
  app.use("*", authenticate);

  // A client opening a standalone SSE stream must get a stream or 405
  // (Streamable HTTP); streams live at subscriptions/listen instead.
  app.get("/", (c) => {
    const accept = c.req.header("accept") ?? "";
    if (accept.includes("text/event-stream")) return c.body(null, 405, { Allow: "POST" });
    // A person in a browser gets the guide (plans/14); clients get the facts.
    if (accept.includes("text/html")) return c.html(guideHtml(product(c.env.PUBLIC_ORIGIN), { summary: SUMMARY }));
    return c.json({ name: SERVER_INFO.name, protocol: PROTOCOL_LATEST, transport: "streamable-http", endpoint: "/mcp", auth: "bearer" });
  });

  app.post("/", async (c) => {
    const viewer = c.var.viewer;
    if (!viewer) {
      c.header("WWW-Authenticate", bearerChallenge(c.env.PUBLIC_ORIGIN));
      return c.json({ error: "unauthenticated", message: "A bearer token is required" }, 401);
    }
    let payload: unknown;
    try {
      payload = await c.req.json();
    } catch {
      return c.json(fail(null, ERR.PARSE, "Body is not JSON"), 400);
    }
    const authorization = c.req.header("authorization") ?? "";
    const messages = Array.isArray(payload) ? payload : [payload];
    const rate = await hit(c.env, `mcp:${viewer.tokenId ?? viewer.personId}`, LIMITS.mcpCalls);
    if (!rate.allowed) {
      const seconds = Math.ceil((rate.retryAfterMs ?? 60_000) / 1000);
      c.header("Retry-After", String(seconds));
      return c.json(fail(null, -32000, `Over 360 requests this minute; try again in ${seconds} seconds. Bulk tools (add_items, update_items, set_order, mark_things) take many things in one call.`, { retry_after_seconds: seconds, limit: "minute" }), 429);
    }
    if (messages.length === 1 && isRequest(messages[0]) && messages[0].method === "subscriptions/listen") {
      const req = messages[0];
      const uris = Array.isArray(req.params?.uris) ? (req.params!.uris as string[]) : [];
      const subs = await resolveSubscriptions(c.env, viewer, uris);
      return listenStream(c.env, req.id ?? null, subs, opts.listen);
    }
    const responses: JsonRpcResponse[] = [];
    for (const m of messages) {
      if (!isRequest(m)) {
        responses.push(fail(null, ERR.INVALID_REQUEST, "Not a JSON-RPC 2.0 request"));
        continue;
      }
      if (m.id === undefined || m.method.startsWith("notifications/")) continue; // notifications get no response
      responses.push(await handle(c.env, c.executionCtx as unknown as ExecutionContext, viewer, authorization, m));
    }
    if (responses.length === 0) return c.body(null, 202);
    return c.json(Array.isArray(payload) ? responses : responses[0]);
  });

  app.delete("/", (c) => c.body(null, 405));
  return app;
}

async function handle(env: Env, ctx: ExecutionContext, viewer: Viewer, authorization: string, req: JsonRpcRequest): Promise<JsonRpcResponse> {
  const id = req.id ?? null;
  const params = req.params ?? {};
  try {
    switch (req.method) {
      case "initialize":
        return ok(id, {
          protocolVersion: negotiate(params.protocolVersion),
          capabilities: { tools: { listChanged: false }, resources: { subscribe: false, listChanged: false }, prompts: { listChanged: false }, subscriptions: {} },
          serverInfo: SERVER_INFO,
          instructions:
            "You act as the connected person: you see and change exactly what they can. Use resolve_entity before add_items; ask when confidence is low. " +
            "Tools that widen an audience or delete return input_required; show the message and retry with requestState once the person agrees. " +
            "Limits, per token: 360 requests and 360 writes a minute, and 5,000 things written an hour and 20,000 a day (a write costs the number of things in it). " +
            "Use the bulk tools (add_items, update_items, move_items, copy_items, remove_items, set_order, mark_things) rather than one call per thing; on a 429, wait as its message says. " +
            "A Person is a public figure found by a wikidata: or imdb: id (someone the person knows is a Contact); credits answers who did what on a film, series, book, or album. " +
            "A Recast (subtype DreamCast) recasts a film: lookup or resolve_entity finds the film's wikidata: id, resolve_entity then create_entity stores it, credits gives its cast and character names, and get_type_schema DreamCast gives the body; give about.url (the film's Wikipedia or IMDb page) for its poster. Portraits and the poster are filled on save.",
        });
      case "ping":
        return ok(id, {});
      case "tools/list":
        return ok(id, { tools: tools.filter((t) => viewer.clientId === "session" || viewer.scopes.includes(t.scope)).map(describeTool) });
      case "tools/call": {
        const name = String(params.name ?? "");
        const t = toolByName.get(name);
        if (!t) return fail(id, ERR.INVALID_PARAMS, `Unknown tool ${name}`);
        const args = (params.arguments ?? {}) as Record<string, unknown>;
        if (viewer.clientId !== "session" && !viewer.scopes.includes(t.scope)) {
          return ok(id, { content: [{ type: "text", text: `This token lacks the ${t.scope} scope; reconnect with it to use ${name}.` }], isError: true });
        }
        // Agreement arrives as the requestState handed out, or as confirm: true from a host without elicitation.
        const { requestState, confirm, ...rest } = args;
        const reason = await needsConfirmation(env, t, rest);
        if (reason && confirm !== true && !(await requestStateValid(env, viewer, t, rest, requestState))) {
          const state = await requestStateFor(env, viewer, t, rest);
          return ok(id, {
            status: "input_required",
            requestState: state,
            content: [{ type: "text", text: `${reason} Ask the person, and once they agree call ${name} again with the same arguments plus confirm: true.` }],
            input: { type: "confirmation", message: reason, tool: name, arguments: rest },
          });
        }
        return ok(id, await dispatch(env, ctx, authorization, t, rest));
      }
      case "resources/list":
        return ok(id, { resources: await listResources(env, viewer) });
      case "resources/templates/list":
        return ok(id, { resourceTemplates: templates });
      case "resources/read": {
        const uri = String(params.uri ?? "");
        const r = await readResource(env, ctx, authorization, uri);
        if (r.status >= 400) return fail(id, r.status === 404 ? -32002 : ERR.INTERNAL, r.status === 404 ? `Resource not found: ${uri}` : `Read failed: ${r.status}`, { uri });
        return ok(id, { contents: [{ uri, mimeType: "application/json", text: r.text }] });
      }
      case "resources/subscribe":
        return fail(id, ERR.METHOD_NOT_FOUND, "Use subscriptions/listen (MCP 2026-07-28)");
      case "prompts/list":
        return ok(id, { prompts });
      case "prompts/get": {
        const name = String(params.name ?? "");
        const messages = promptMessages(name, (params.arguments ?? {}) as Record<string, string>);
        if (!messages) return fail(id, ERR.INVALID_PARAMS, `Unknown prompt ${name}`);
        return ok(id, { description: prompts.find((p) => p.name === name)?.description, messages });
      }
      case "completion/complete":
        return ok(id, { completion: { values: [], hasMore: false } });
      case "logging/setLevel":
        return ok(id, {});
      default:
        return fail(id, ERR.METHOD_NOT_FOUND, `Method not found: ${req.method}`);
    }
  } catch (err) {
    console.error("mcp", req.method, err);
    return fail(id, ERR.INTERNAL, (err as Error).message);
  }
}
