# Muse

Meta's Muse has no MCP menu, and Muse Code ships no MCP at all. Both still reach Menagerie. The connector and the skill here are the same ones every other host gets; nothing is written twice.

## Muse (the agent)

Ask Muse to connect `https://menagerie.fyi/mcp`. One sentence does it:

> Connect Menagerie as an MCP server at https://menagerie.fyi/mcp and sign in when it asks.

Muse builds the bridge itself and completes OAuth on first use; there is nothing to store. If a Muse without MCP support turns up, the REST API is at `https://menagerie.fyi/api` with the OpenAPI document at `https://menagerie.fyi/openapi.yaml` and a personal token from https://menagerie.fyi/settings, kept in Muse's Secure Credentials Store.

## Muse Code

Copy or link `skill/` (the `menagerie` skill, one `SKILL.md`) into the skills folder Muse Code reads. It is the same file as `agents/claude/skills/menagerie/SKILL.md`, also served at `https://menagerie.fyi/skill.md`.
