import { describe, expect, it } from "vitest";
import tools from "@menagerie/spec/tools.json";
import { api } from "../src/api";
import { operations, openapiPath } from "../src/api/spec";

// Tools plan 06 and the distillation name. add_items stands for "add_item(s)".
// friends_map and place_page were never built and left the spec (plans/06).
const REQUIRED_TOOLS = [
  "resolve_entity", "get_entity", "search_entities",
  "list_collections", "get_collection", "create_collection", "update_collection", "add_items",
  "remove_item", "reorder", "duplicate_collection", "follow_collection",
  "compare", "next_comparison",
  "annotate", "comment", "react", "set_status",
  "get_acl", "grant", "revoke", "create_link", "invite",
  "search_people", "add_friend", "list_friends", "create_group", "add_to_group",
  "overlap", "feed", "notifications",
  "export_collection", "export_entity", "delete_collection",
];

describe("spec/openapi.yaml", () => {
  it("names every tool plan 06 and the distillation list", () => {
    const names = new Set(tools.map((t) => t.name));
    const missing = REQUIRED_TOOLS.filter((n) => !names.has(n));
    expect(missing).toEqual([]);
  });

  it("names no tool whose route the Worker doesn't serve", () => {
    const served = new Set(api.routes.filter((r) => r.method !== "ALL").map((r) => `${r.method} ${openapiPath(r.path.replace(/^\/api/, ""))}`));
    const unserved = operations.filter((o) => o.mount === "api" && o.tool && !served.has(`${o.method} ${o.path}`)).map((o) => o.tool);
    expect(unserved).toEqual([]);
  });

  it("tells agents a place's picture is its Maps photo first, its website's only without one (plans/38, 39)", () => {
    const resolve = tools.find((t) => t.name === "resolve_entity")!;
    expect(resolve.description).toMatch(/for a place, its Google Maps\s+photo when one was read, else its website's/);
  });

  it("gives every tool a scope and a flat input object", () => {
    for (const t of tools) {
      expect(t.scope, t.name).toMatch(/^(read|write:collections|write:social|share)$/);
      expect(t.inputSchema.type, t.name).toBe("object");
    }
  });

  it("gives no tool a confirmation argument (plans/62, decision 4)", () => {
    for (const t of tools) {
      const props = Object.keys((t.inputSchema as { properties?: Record<string, unknown> }).properties ?? {});
      expect(props, t.name).not.toContain("confirm");
      expect(props, t.name).not.toContain("requestState");
    }
  });
});

describe("the Worker serves only routes the spec describes", () => {
  const described = new Set(operations.filter((o) => o.mount === "api").map((o) => `${o.method} ${o.path}`));

  it("every mounted route is an operation", () => {
    const served = api.routes
      .filter((r) => r.method !== "ALL")
      .map((r) => `${r.method} ${openapiPath(r.path.replace(/^\/api/, ""))}`);
    const undocumented = [...new Set(served)].filter((s) => !described.has(s));
    expect(undocumented).toEqual([]);
  });

  it("every implemented operation validates", async () => {
    // Each route mounts validated(); a route without it would accept anything.
    const handlersPerRoute = new Map<string, number>();
    for (const r of api.routes) {
      if (r.method === "ALL") continue;
      const key = `${r.method} ${r.path}`;
      handlersPerRoute.set(key, (handlersPerRoute.get(key) ?? 0) + 1);
    }
    for (const [key, count] of handlersPerRoute) expect(count, key).toBeGreaterThanOrEqual(2);
  });
});
