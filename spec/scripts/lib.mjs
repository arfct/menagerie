import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import YAML from "yaml";

export const specDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const specPath = path.join(specDir, "openapi.yaml");
export const generatedDir = path.join(specDir, "generated");

export const METHODS = ["get", "post", "put", "patch", "delete"];

export function loadSpec() {
  return YAML.parse(readFileSync(specPath, "utf8"));
}

/** Resolve a local JSON pointer such as #/components/schemas/Id. */
function resolvePointer(doc, ref) {
  if (!ref.startsWith("#/")) throw new Error(`Only local refs are supported: ${ref}`);
  return ref
    .slice(2)
    .split("/")
    .map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"))
    .reduce((node, key) => {
      if (node == null || !(key in node)) throw new Error(`Unresolved ref ${ref}`);
      return node[key];
    }, doc);
}

/** Inline every $ref. The document has no recursive schemas, so this terminates. */
export function deref(doc, node, seen = new Set()) {
  if (Array.isArray(node)) return node.map((n) => deref(doc, n, seen));
  if (node && typeof node === "object") {
    if (typeof node.$ref === "string") {
      if (seen.has(node.$ref)) throw new Error(`Recursive ref ${node.$ref}`);
      const target = resolvePointer(doc, node.$ref);
      const next = new Set(seen);
      next.add(node.$ref);
      const { $ref: _ref, ...rest } = node;
      return { ...deref(doc, target, next), ...deref(doc, rest, next) };
    }
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, deref(doc, v, seen)]));
  }
  return node;
}

/**
 * Every operation, flattened: path-level parameters merged, refs inlined,
 * the JSON request body schema pulled out, and the x- extensions read.
 */
export function operations(doc) {
  const out = [];
  for (const [p, pathItem] of Object.entries(doc.paths)) {
    const pathParams = pathItem.parameters ?? [];
    const pathServers = pathItem.servers;
    for (const method of METHODS) {
      const op = pathItem[method];
      if (!op) continue;
      const params = deref(doc, [...pathParams, ...(op.parameters ?? [])]);
      const jsonBody = op.requestBody?.content?.["application/json"]?.schema;
      const security = op.security ?? doc.security;
      out.push({
        operationId: op.operationId,
        method: method.toUpperCase(),
        path: p,
        mount: pathServers ? "root" : "api",
        summary: op.summary ?? "",
        description: op.description ?? "",
        tags: op.tags ?? [],
        tool: op["x-mcp-tool"] ?? null,
        scope: op["x-scope"] ?? null,
        confirm: op["x-confirm"] ?? null,
        openWorld: Boolean(op["x-open-world"]),
        public: Array.isArray(security) && security.length === 0,
        params: params.map((prm) => ({
          name: prm.name,
          in: prm.in,
          required: Boolean(prm.required),
          description: prm.description ?? "",
          schema: prm.schema ?? {},
          ...(prm["x-mcp-argument"] ? { argument: prm["x-mcp-argument"] } : {}),
        })),
        body: jsonBody ? { required: Boolean(op.requestBody.required), schema: deref(doc, jsonBody) } : null,
        responses: Object.keys(op.responses ?? {}),
      });
    }
  }
  return out;
}

/** The MCP tool for an operation: one flat input object of params and body fields. */
export function toolFor(op) {
  const properties = {};
  const required = [];
  for (const prm of op.params) {
    // A header reaches a tool under its x-mcp-argument name (Idempotency-Key as idempotency_key); a header without one is not a tool argument.
    if (prm.in === "header" && !prm.argument) continue;
    const name = prm.argument ?? prm.name;
    properties[name] = { ...prm.schema, ...(prm.description ? { description: prm.description } : {}) };
    if (prm.required) required.push(name);
  }
  if (op.body) {
    const s = op.body.schema;
    if (s.type === "object" && s.properties) {
      for (const [k, v] of Object.entries(s.properties)) {
        if (k in properties) throw new Error(`${op.operationId}: body field ${k} collides with a parameter`);
        properties[k] = v;
      }
      if (op.body.required) required.push(...(s.required ?? []));
    } else {
      properties.body = s;
      if (op.body.required) required.push("body");
    }
  }
  if (op.confirm) {
    // A host with elicitation retries with the requestState it was handed; one without lets the person agree and passes confirm.
    properties.confirm = { type: "boolean", description: "Pass true once the person has agreed to the confirmation this tool asked for." };
    properties.requestState = { type: "string", description: "The requestState from this tool's input_required reply, once the person has agreed." };
  }
  const description = [op.summary, op.description].filter(Boolean).join("\n\n").trim();
  return {
    name: op.tool,
    operationId: op.operationId,
    description,
    inputSchema: { type: "object", properties, ...(required.length ? { required } : {}), additionalProperties: false },
    scope: op.scope,
    confirm: op.confirm,
    annotations: {
      readOnlyHint: op.method === "GET",
      destructiveHint: op.method === "DELETE" || Boolean(op.confirm),
      idempotentHint: op.method === "GET" || op.method === "PUT" || op.method === "DELETE",
      openWorldHint: op.openWorld,
    },
    securitySchemes: [{ type: "oauth2", scopes: [op.scope] }],
  };
}
