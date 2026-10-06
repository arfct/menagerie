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

export const AGENT_PATHS = new Set(["/skill.md", "/llms.txt", "/openapi.yaml", "/bot"]);

/** Who MenagerieBot is, for a site operator who finds it in their logs (plans/10, Where the fetch runs). */
const BOT_PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>MenagerieBot</title>
<style>body{margin:0;background:#fafaf9;color:#1c1917;font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}@media(prefers-color-scheme:dark){body{background:#0c0a09;color:#f5f5f4}}main{max-width:620px;margin:0 auto;padding:40px 20px}h1{font-size:24px}code{font:13px ui-monospace,Menlo,monospace}</style>
<main><h1>MenagerieBot</h1>
<p>MenagerieBot fetches a page when a person saves its link to <a href="https://menagerie.fyi">Menagerie</a>, the way a chat app unfurls a link someone pastes. It reads the page's title, description, Open Graph and Twitter card fields, structured data (JSON-LD), and the address of its preview image, and nothing else: no page text is stored.</p>
<p>It identifies itself as <code>Mozilla/5.0 (compatible; MenagerieBot/1.0; +https://menagerie.fyi/bot)</code>. It fetches one page per save, follows at most five redirects, reads at most two megabytes, and remembers what it read for thirty days, so the same link saved twice is fetched once. It never fetches on a schedule or follows links, so it does not read robots.txt, as link unfurlers generally do not.</p>
<p>The preview image is copied once and served from Menagerie, so your server is not asked for it every time someone views the save.</p>
<p>Questions or a request to stop: <a href="https://github.com/arfct/menagerie/issues">github.com/arfct/menagerie</a>.</p></main></html>`;

export function agentsApp() {
  const app = new Hono<{ Bindings: Env }>();
  const text = (body: string, type: string) => new Response(body, { headers: { "content-type": `${type}; charset=utf-8`, "x-content-type-options": "nosniff", "access-control-allow-origin": "*", "cache-control": "public, max-age=300" } });
  app.get("/skill.md", (c) => text(skillFor(c.env.PUBLIC_ORIGIN), "text/markdown"));
  app.get("/llms.txt", (c) => text(guideMarkdown(product(c.env.PUBLIC_ORIGIN), { summary: SUMMARY }), "text/markdown"));
  app.get("/openapi.yaml", (c) => text(openapiFor(c.env.PUBLIC_ORIGIN), "application/yaml"));
  app.get("/bot", () => text(BOT_PAGE, "text/html"));
  return app;
}
