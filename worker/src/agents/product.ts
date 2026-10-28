import type { Product } from "@arfct/agent-connection";

// What Menagerie tells the shared connection guide about itself (plans/14):
// the endpoints at one origin. Everything a host needs follows from this.

export const SUMMARY = "Menagerie keeps things once, lists them on the person's terms, and shares them with exactly the people they choose. An agent connected here is the person who connected it: it sees what they see, and every write carries its name. Before adding a type for the first time, read the type catalog at /api/types (the MCP resource collections://types): it names the identifiers each type may carry, such as nintendo: and igdb: for a video game, so two saves of one thing become one record. Limits, per token: 360 MCP requests and 360 writes a minute, and 5,000 things written an hour and 20,000 a day, where a write costs the number of things in it; past one, a 429 says when to try again. Use the bulk tools (add_items, update_items, move_items, copy_items, remove_items, set_order, mark_things) rather than one call per thing. To link a collection, give its url field as returned; never compose one (the address is /@{handle}/{slug}; /c/{id} takes the collection's id).";

export function product(origin: string): Product {
  return {
    name: "Menagerie",
    slug: "menagerie",
    origin,
    api: `${origin}/api`,
    openapi: `${origin}/openapi.yaml`,
    skill: `${origin}/skill.md`,
    settings: `${origin}/settings`,
    source: "https://github.com/arfct/menagerie",
    marketplace: "arfct/menagerie",
  };
}
