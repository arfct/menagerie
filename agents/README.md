# agents

How each agent host connects to the MCP server at `menagerie.fyi/mcp`. The server itself is `worker/src/mcp`; nothing here runs on the server. Plan: [plans/14-apps-and-extensions.md](../plans/14-apps-and-extensions.md).

- `chatgpt/`: the ChatGPT app: `chatgpt-app-submission.json`, generated from the tool registry, and the review notes.
- `claude/`: the Claude Code plugin: `.claude-plugin/plugin.json`, `.mcp.json`, and `skills/menagerie/SKILL.md`, the one copy of the skill. The repo root's `.claude-plugin/marketplace.json` publishes it; `skills/` (Gemini) and `.agents/skills/` (Codex, Cursor, Copilot) link to it.
- `gemini-extension.json` lives at the repo root because `gemini extensions install` reads it from there.
