import toolsJson from "@menagerie/spec/tools.json";
import type { Env } from "../../workers/env";
import { api } from "../api";
import { honoPath, operationById } from "../api/spec";
<<<<<<< HEAD
import { sign, verify } from "../auth/crypto";
import { sessionSecret } from "../auth/secret";
import type { Scope, Viewer } from "../auth/viewer";
import { grantsFor } from "../collections/store";
=======
import type { Scope } from "../auth/viewer";
>>>>>>> origin/main

// MCP tools are the operations tagged x-mcp-tool, dispatched to the API in
// process with the caller's bearer token. No tool has a path the API does
// not have (plans/01: every UI action is one API call and one MCP tool).
// No tool does what cannot be undone, so none asks first (plans/62,
// decision 4): deletes go to Recently deleted, and purging, revoking all
// access, and deleting the account have no tool.

export interface Tool {
  name: string;
  operationId: string;
  description: string;
  inputSchema: { type: "object"; properties: Record<string, unknown>; required?: string[]; additionalProperties: boolean };
  scope: Scope;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };
  /** What the host needs to call this tool, in _meta (plans/14, the ChatGPT app). */
  securitySchemes: { type: "oauth2"; scopes: string[] }[];
}

export const tools = toolsJson as unknown as Tool[];
export const toolByName = new Map(tools.map((t) => [t.name, t]));

/** The tools/list entry: what MCP hosts see. */
export function describeTool(t: Tool) {
  return {
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
    annotations: { ...t.annotations, title: t.name.replace(/_/g, " ") },
    _meta: { securitySchemes: t.securitySchemes },
  };
}

export interface CallResult {
  content: { type: "text"; text: string }[];
  structuredContent?: unknown;
  isError?: boolean;
  [k: string]: unknown;
}

<<<<<<< HEAD
/** Does this call need the host to confirm first? */
export async function needsConfirmation(env: Env, t: Tool, args: Record<string, unknown>): Promise<string | null> {
  switch (t.confirm) {
    case true:
      return `${t.name} cannot be undone.`;
    case "public":
      return args.principal_kind === "public" ? "This makes the collection visible to anyone, including search engines." : null;
    case "all":
      return args.all === true ? "This removes every grant and the link; only you will be able to see the collection." : null;
    case "shared": {
      const id = typeof args.id === "string" ? args.id : null;
      if (!id) return null;
      const grants = await grantsFor(env, id);
      return grants.length > 0 ? "This collection is shared; removing an item affects everyone who can see it." : null;
    }
    default:
      return null;
  }
}

/** An opaque, signed token binding the confirmation to this tool, these arguments, and this person. */
export async function requestStateFor(env: Env, viewer: Viewer, t: Tool, args: Record<string, unknown>): Promise<string> {
  const payload = JSON.stringify({ t: t.name, a: args, p: viewer.personId, exp: Date.now() + 10 * 60_000 });
  return sign(sessionSecret(env), payload);
}

export async function requestStateValid(env: Env, viewer: Viewer, t: Tool, args: Record<string, unknown>, state: unknown): Promise<boolean> {
  if (typeof state !== "string") return false;
  const payload = await verify(sessionSecret(env), state);
  if (!payload) return false;
  try {
    const p = JSON.parse(payload) as { t: string; a: unknown; p: string; exp: number };
    return p.t === t.name && p.p === viewer.personId && p.exp > Date.now() && JSON.stringify(p.a) === JSON.stringify(args);
  } catch {
    return false;
  }
}

/** Builds the API request for a tool call and runs it in process. */
=======
>>>>>>> origin/main
/** The arguments a tool doesn't take; a call naming one is refused rather than run without it. */
export function unknownArguments(t: Tool, args: Record<string, unknown>): string[] {
  const allowed = new Set(Object.keys(t.inputSchema.properties ?? {}));
  return Object.keys(args).filter((k) => !allowed.has(k));
}

/** Builds the API request for a tool call and runs it in process. */
export async function dispatch(env: Env, ctx: ExecutionContext, authorization: string, t: Tool, args: Record<string, unknown>): Promise<CallResult> {
  const op = operationById.get(t.operationId);
  if (!op) return { content: [{ type: "text", text: `No operation for ${t.name}` }], isError: true };
  // An argument a tool doesn't take would be dropped without a word, and the call would seem to have done what was asked.
  const unknown = unknownArguments(t, args);
  if (unknown.length) {
    const takes = Object.keys(t.inputSchema.properties ?? {});
    const paging = unknown.some((k) => ["page", "offset", "limit", "per_page", "page_size", "start"].includes(k)) && takes.includes("cursor") ? " To page, pass the `next` value from the previous result as `cursor`." : "";
    return { content: [{ type: "text", text: `invalid: ${t.name} doesn't take ${unknown.map((k) => `\`${k}\``).join(", ")}. It takes ${takes.map((k) => `\`${k}\``).join(", ")}.${paging}` }], isError: true };
  }
  let path = honoPath(op.path);
  const query = new URLSearchParams();
  const body: Record<string, unknown> = {};
  const used = new Set<string>();
  const headers: Record<string, string> = { authorization, accept: "application/json" };
  for (const p of op.params) {
    const arg = p.argument ?? p.name;
    const v = args[arg];
    if (v === undefined) continue;
    used.add(arg);
    if (p.in === "path") path = path.replace(`:${p.name}`, encodeURIComponent(String(v)));
    else if (p.in === "query") query.set(p.name, String(v));
    else if (p.in === "header") headers[p.name] = String(v);
  }
  for (const [k, v] of Object.entries(args)) if (!used.has(k)) body[k] = v;
  const url = `http://mcp.internal/api${path}${query.size ? `?${query}` : ""}`;
  const init: RequestInit = { method: op.method, headers };
  if (op.body && Object.keys(body).length) {
    (init.headers as Record<string, string>)["content-type"] = "application/json";
    init.body = JSON.stringify(body);
  } else if (op.body?.required) {
    (init.headers as Record<string, string>)["content-type"] = "application/json";
    init.body = "{}";
  }
  const res = await api.request(url, init, env, ctx);
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!res.ok) {
    const msg = parsed && typeof parsed === "object" ? `${(parsed as { error?: string }).error ?? res.status}: ${(parsed as { message?: string }).message ?? op.summary}` : `${res.status} ${text.slice(0, 200)}`;
    return { content: [{ type: "text", text: msg }], isError: true, structuredContent: parsed ?? undefined };
  }
  if (res.status === 204 || text === "") return { content: [{ type: "text", text: `${t.name}: done` }] };
  if (parsed === null) return { content: [{ type: "text", text }] };
  return { content: [{ type: "text", text: JSON.stringify(parsed, null, 2) }], structuredContent: parsed };
}
