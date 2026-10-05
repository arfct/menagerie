# agents

How each agent host connects to the MCP server at `menagerie.fyi/mcp`. The server itself is `worker/src/mcp`; nothing here runs on the server. Plan: [plans/14-apps-and-extensions.md](../plans/14-apps-and-extensions.md).

The per-host instructions (what Claude, ChatGPT, Gemini, Cursor, VS Code, Muse, and any other client need) are not written here: they come from [arfct/agent-connection](https://github.com/arfct/agent-connection), which Menagerie feeds its endpoints (`worker/src/agents/product.ts`). That one table renders the Agents panel in Settings, `/llms.txt`, the page a browser sees at `/mcp`, and the ChatGPT submission. The Worker also serves `/skill.md` and `/openapi.yaml`.

- `chatgpt/`: the ChatGPT app: `app.json` (the hand-written half: app info, test cases, justification overrides) and `chatgpt-app-submission.json`, generated from it and the tool registry by `npm run build -w spec`.
- `claude/`: the Claude Code plugin: `.claude-plugin/plugin.json`, `.mcp.json`, and `skills/menagerie/SKILL.md`, the one copy of the skill. The repo root's `.claude-plugin/marketplace.json` publishes it; `skills/` (Gemini) and `.agents/skills/` (Codex, Cursor, Copilot) link to it.
- `muse/`: how Meta's Muse connects without an MCP menu (a custom connector from the MCP URL or the OpenAPI document with a stored token) and the skill for Muse Code.
- `gemini-extension.json` lives at the repo root because `gemini extensions install` reads it from there.
