import { Validator, type Schema } from "@cfworker/json-schema";
import type { Context, MiddlewareHandler } from "hono";
import operationsJson from "@menagerie/spec/operations.json";
import type { ApiEnv } from "./index";
import { idempotent, takesIdempotencyKey } from "./idempotency";

// The generated operations and a middleware that validates a request against
// its operation. Every route in src/api mounts `validated("<operationId>")`;
// tests/spec.test.ts fails when a route has no operation or an operation's
// route is missing once its step has landed.

export interface Param {
  name: string;
  in: "path" | "query" | "header" | "cookie";
  required: boolean;
  description: string;
  schema: Schema;
  /** The MCP tool's name for a header parameter (x-mcp-argument), when it has one. */
  argument?: string;
}

export interface Operation {
  operationId: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  mount: "api" | "root";
  summary: string;
  description: string;
  tags: string[];
  tool: string | null;
  scope: "read" | "write:collections" | "write:social" | "share" | null;
  confirm: string | boolean | null;
  public: boolean;
  params: Param[];
  body: { required: boolean; schema: Schema } | null;
  responses: string[];
}

export const operations = operationsJson as unknown as Operation[];
export const operationById = new Map(operations.map((op) => [op.operationId, op]));

/** OpenAPI `{id}` to Hono `:id`. */
export function honoPath(openapiPath: string): string {
  return openapiPath.replace(/\{([^}]+)\}/g, ":$1");
}

/** Hono `:id` to OpenAPI `{id}`. */
export function openapiPath(honoRoutePath: string): string {
  return honoRoutePath.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, "{$1}");
}

export interface Validated {
  operation: Operation;
  params: Record<string, string>;
  query: Record<string, unknown>;
  body: unknown;
}

declare module "hono" {
  interface ContextVariableMap {
    validated: Validated;
  }
}

const validators = new Map<string, Validator>();
function validatorFor(key: string, schema: Schema): Validator {
  let v = validators.get(key);
  if (!v) {
    v = new Validator(schema, "2020-12", false);
    validators.set(key, v);
  }
  return v;
}

function schemaTypes(schema: Schema): string[] {
  const t = (schema as { type?: string | string[] }).type;
  return t === undefined ? [] : Array.isArray(t) ? t : [t];
}

/** Query strings arrive as text; coerce to what the schema declares before validating. */
function coerce(raw: string, schema: Schema): unknown {
  const types = schemaTypes(schema);
  if (types.includes("integer") && /^-?\d+$/.test(raw)) return Number(raw);
  if (types.includes("number") && /^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  if (types.includes("boolean") && (raw === "true" || raw === "false")) return raw === "true";
  return raw;
}

function paramsSchema(params: Param[], where: Param["in"]): Schema {
  const properties: Record<string, Schema> = {};
  const required: string[] = [];
  for (const p of params) {
    if (p.in !== where) continue;
    properties[p.name] = p.schema;
    if (p.required) required.push(p.name);
  }
  return { type: "object", properties, ...(required.length ? { required } : {}) };
}

function invalid(c: Context, where: string, errors: unknown) {
  return c.json({ error: "invalid", message: `Invalid ${where}`, details: errors }, 400);
}

/**
 * Validates path params, query, and JSON body against the operation and puts
 * the parsed input on c.var.validated. A missing operationId is a programming
 * error and throws at startup, not at request time.
 */
export function validated(operationId: string): MiddlewareHandler<ApiEnv> {
  const op = operationById.get(operationId);
  if (!op) throw new Error(`No operation ${operationId} in spec/openapi.yaml`);
  const pathSchema = paramsSchema(op.params, "path");
  const querySchema = paramsSchema(op.params, "query");
  const queryParams = op.params.filter((p) => p.in === "query");
  const idempotencyKeyed = takesIdempotencyKey(op);

  return async (c, next) => {
    const params = c.req.param() as Record<string, string>;
    const pathResult = validatorFor(`${operationId}:path`, pathSchema).validate(params);
    if (!pathResult.valid) return c.json({ error: "not_found" }, 404);

    const query: Record<string, unknown> = {};
    for (const p of queryParams) {
      const raw = c.req.query(p.name);
      if (raw !== undefined) query[p.name] = coerce(raw, p.schema);
    }
    const queryResult = validatorFor(`${operationId}:query`, querySchema).validate(query);
    if (!queryResult.valid) return invalid(c, "query", queryResult.errors);

    let body: unknown = undefined;
    if (op.body) {
      const type = c.req.header("content-type") ?? "";
      const hasBody = c.req.raw.body !== null && type.includes("application/json");
      if (hasBody) {
        try {
          body = await c.req.json();
        } catch {
          return invalid(c, "body", [{ error: "Body is not JSON" }]);
        }
      } else if (op.body.required) {
        return invalid(c, "body", [{ error: "A JSON body is required" }]);
      }
      if (body !== undefined) {
        const bodyResult = validatorFor(`${operationId}:body`, op.body.schema).validate(body);
        if (!bodyResult.valid) return invalid(c, "body", bodyResult.errors);
      }
    }

    c.set("validated", { operation: op, params, query, body });
    if (idempotencyKeyed) return idempotent(c, op, { params, query, body }, next);
    await next();
  };
}
