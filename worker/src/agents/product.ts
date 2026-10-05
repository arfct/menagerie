import type { Product } from "@arfct/agent-connection";

// What Menagerie tells the shared connection guide about itself (plans/14):
// the endpoints at one origin. Everything a host needs follows from this.

export const SUMMARY = "Menagerie keeps things once, lists them on the person's terms, and shares them with exactly the people they choose. An agent connected here is the person who connected it: it sees what they see, and every write carries its name. Before adding a type for the first time, read the type catalog at /api/types (the MCP resource collections://types): it names the identifiers each type may carry, such as nintendo: and igdb: for a video game, so two saves of one thing become one record.";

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
