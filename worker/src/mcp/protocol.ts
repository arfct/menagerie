// JSON-RPC 2.0 shapes and the MCP protocol versions this server speaks.
// The server is stateless: no session id, no per-connection state, so it
// fits the 2026-07-28 specification (sessions removed) and still answers
// 2025-11-25 clients, which treat the session header as optional.

export const PROTOCOL_LATEST = "2026-07-28";
export const PROTOCOL_SUPPORTED = [PROTOCOL_LATEST, "2025-11-25", "2025-06-18"] as const;

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: JsonRpcError;
}

export const ERR = {
  PARSE: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL: -32603,
} as const;

export function ok(id: JsonRpcResponse["id"], result: unknown): JsonRpcResponse {
  return { jsonrpc: "2.0", id, result };
}

export function fail(id: JsonRpcResponse["id"], code: number, message: string, data?: unknown): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message, ...(data === undefined ? {} : { data }) } };
}

export function isRequest(x: unknown): x is JsonRpcRequest {
  return typeof x === "object" && x !== null && (x as JsonRpcRequest).jsonrpc === "2.0" && typeof (x as JsonRpcRequest).method === "string";
}

export function negotiate(requested: unknown): string {
  if (typeof requested === "string" && (PROTOCOL_SUPPORTED as readonly string[]).includes(requested)) return requested;
  return PROTOCOL_LATEST;
}
