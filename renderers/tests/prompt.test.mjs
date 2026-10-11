import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBody } from "@menagerie/spec/catalog/schema";
import { markdownOfPrompt, parsePrompt, promptFromMarkdown, promptKindOf } from "../src/prompt/body.ts";

// A prompt's two bodies (plans/43): the former markdown with front matter
// and the JSON-LD Prompt read into one prompt; the editor writes front
// matter and drafts the Prompt it says, which passes the Prompt schema.

const OLD = "---\nname: Editor\nkind: system\nmodel: claude-opus\ntags: writing, edit\n---\n\nYou are a careful editor.\n\nCut every sentence that says nothing.\n";

test("front matter maps to the Prompt's terms", () => {
  assert.deepEqual(promptFromMarkdown(OLD), {
    "@context": "https://types.artifact.com/context.jsonld",
    "@type": "Prompt",
    name: "Editor",
    text: "You are a careful editor.\n\nCut every sentence that says nothing.",
    promptKind: "SystemPrompt",
    intendedModel: "claude-opus",
    keywords: ["writing", "edit"],
  });
});

test("both bodies read as the same prompt", () => {
  const body = promptFromMarkdown(OLD);
  assert.deepEqual(parsePrompt(JSON.stringify(body)), parsePrompt(OLD));
});

test("the editor's front matter round-trips", () => {
  const p = parsePrompt(JSON.stringify({ "@type": "Prompt", name: "Planner", text: "# Plan\n\nThink first.", promptKind: "AgentPrompt", keywords: "plans, agents", description: "Plans before acting" }));
  const md = markdownOfPrompt(p);
  assert.match(md, /^---\nname: Planner\nkind: agent\nmodel: \ntags: plans, agents\ndescription: Plans before acting\n---\n\n# Plan/);
  assert.deepEqual(parsePrompt(md), p);
});

test("a prompt without a name is named by its first line; without front matter it is all text", () => {
  const body = promptFromMarkdown("## Review the **diff**\n\nLook for bugs.");
  assert.equal(body.name, "Review the diff");
  assert.equal(body.text, "## Review the **diff**\n\nLook for bugs.");
  assert.equal(body.promptKind, undefined);
});

test("kinds read from the front matter word or the member; anything else is dropped", () => {
  assert.equal(promptKindOf("system"), "SystemPrompt");
  assert.equal(promptKindOf("User"), "UserPrompt");
  assert.equal(promptKindOf("artifact:SkillPrompt"), "SkillPrompt");
  assert.equal(promptKindOf("https://types.artifact.com/AgentPrompt"), "AgentPrompt");
  assert.equal(promptKindOf("tool"), null);
  assert.equal(promptFromMarkdown("---\nkind: tool\n---\nHi").promptKind, undefined);
});

test("every body the editor writes passes the Prompt schema", () => {
  for (const md of [OLD, "Just text", "---\nname: \nkind: system\nmodel: \ntags: \n---\n\nHello"]) assert.deepEqual(checkBody("Prompt", promptFromMarkdown(md)), []);
});
