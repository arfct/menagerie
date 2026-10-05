import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { HOSTS, setupFor } from "@arfct/agent-connection";
import tools from "@menagerie/spec/tools.json";
import geminiExtension from "../../gemini-extension.json";
import submission from "../../agents/chatgpt/chatgpt-app-submission.json";
import pluginMcp from "../../agents/claude/.mcp.json";
import { agentsApp, CANONICAL_ORIGIN, skillFor } from "../src/agents/routes";
import { product } from "../src/agents/product";
import { mcpApp } from "../src/mcp/server";

// Plan 14, agents: every place that names the MCP URL agrees, the
// submission lists exactly the server's tools, and the guide, skill, and
// OpenAPI document are served addressed to the serving origin.

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const origin = "https://collections.test";
const testEnv = { ...env, PUBLIC_ORIGIN: origin };
const agents = agentsApp();

describe("the agent host files agree", () => {
  it("names one MCP URL in the plugin, the Gemini extension, and the skill", () => {
    const mcp = `${CANONICAL_ORIGIN}/mcp`;
    expect(pluginMcp.mcpServers.menagerie.url).toBe(mcp);
    expect(geminiExtension.mcpServers.menagerie.httpUrl).toBe(mcp);
    expect(skillFor(CANONICAL_ORIGIN)).toContain(mcp);
    expect(setupFor(product(CANONICAL_ORIGIN), "claude").snippets[1]!.text).toBe(`claude mcp add --transport http menagerie ${mcp}`);
  });

  it("submits exactly the tools the server serves, with the hand-written cases naming real tools", () => {
    expect(Object.keys(submission.tools).sort()).toEqual(tools.map((t) => t.name).sort());
    expect(submission.tools.resolve_entity.annotations.openWorldHint).toBe(true);
    expect(submission.tools.delete_collection.annotations.destructiveHint).toBe(true);
    expect(submission.test_cases.length).toBeGreaterThanOrEqual(5);
    expect(submission.negative_test_cases.length).toBeGreaterThanOrEqual(3);
  });

  it("gives every host a setup that names this product", () => {
    for (const h of HOSTS) {
      const s = setupFor(product(CANONICAL_ORIGIN), h.id);
      expect(s.snippets.length, h.id).toBeGreaterThan(0);
      expect(s.snippets.some((x) => x.text.includes("menagerie")), h.id).toBe(true);
    }
  });
});

describe("what an agent fetches first", () => {
  it("serves the skill, the guide, and the OpenAPI document at the serving origin", async () => {
    const skill = await agents.request(`${origin}/skill.md`, {}, testEnv, ctx);
    expect(skill.status).toBe(200);
    expect(skill.headers.get("content-type")).toMatch(/text\/markdown/);
    const skillText = await skill.text();
    expect(skillText).toMatch(/^---\nname: menagerie\n/);
    expect(skillText).toContain(`${origin}/mcp`);
    expect(skillText).not.toContain(CANONICAL_ORIGIN);

    const guide = await agents.request(`${origin}/llms.txt`, {}, testEnv, ctx);
    expect(guide.status).toBe(200);
    const guideText = await guide.text();
    expect(guideText).toMatch(/^# Menagerie for agents\n/);
    expect(guideText).toContain(`gemini mcp add --transport http menagerie ${origin}/mcp`);
    expect(guideText).toContain("## Muse");

    const spec = await agents.request(`${origin}/openapi.yaml`, {}, testEnv, ctx);
    expect(spec.status).toBe(200);
    expect(spec.headers.get("content-type")).toMatch(/application\/yaml/);
    expect(await spec.text()).toContain(`url: ${origin}/api`);
  });

  it("answers a browser at /mcp with the guide and a client with the facts", async () => {
    const mcp = mcpApp();
    const page = await mcp.request("http://x/", { headers: { accept: "text/html,*/*" } }, testEnv, ctx);
    expect(page.headers.get("content-type")).toMatch(/text\/html/);
    const html = await page.text();
    expect(html).toContain("<h1>Menagerie for agents</h1>");
    expect(html).toContain(`${origin}/mcp`);
    const facts = (await (await mcp.request("http://x/", { headers: { accept: "application/json" } }, testEnv, ctx)).json()) as { endpoint: string };
    expect(facts.endpoint).toBe("/mcp");
  });
});
