import { guideMarkdown } from "@arfct/agent-connection";
import openapi from "@menagerie/spec/openapi.yaml?raw";
import { Hono } from "hono";
import skill from "../../../agents/claude/skills/menagerie/SKILL.md?raw";
import type { Env } from "../../workers/env";
import { product, SUMMARY } from "./product";

// What an agent fetches before it connects (plans/14, agents): the skill,
// the guide, and the OpenAPI document, each addressed to this origin so a
// fork or a preview teaches an agent about itself, not about menagerie.fyi.

/** The origin the committed skill and spec are written against. */
export const CANONICAL_ORIGIN = "https://menagerie.fyi";

export function skillFor(origin: string): string {
  return skill.split(CANONICAL_ORIGIN).join(origin);
}

export function openapiFor(origin: string): string {
  return openapi.split(CANONICAL_ORIGIN).join(origin);
}

export const AGENT_PATHS = new Set(["/skill.md", "/llms.txt", "/openapi.yaml"]);

export function agentsApp() {
  const app = new Hono<{ Bindings: Env }>();
  const text = (body: string, type: string) => new Response(body, { headers: { "content-type": `${type}; charset=utf-8`, "x-content-type-options": "nosniff", "access-control-allow-origin": "*", "cache-control": "public, max-age=300" } });
  app.get("/skill.md", (c) => text(skillFor(c.env.PUBLIC_ORIGIN), "text/markdown"));
  app.get("/llms.txt", (c) => text(guideMarkdown(product(c.env.PUBLIC_ORIGIN), { summary: SUMMARY }), "text/markdown"));
  app.get("/openapi.yaml", (c) => text(openapiFor(c.env.PUBLIC_ORIGIN), "application/yaml"));
  return app;
}
