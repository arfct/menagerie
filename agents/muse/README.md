# Muse

Meta's Muse has no MCP menu, and Muse Code ships no MCP at all. Both still reach Menagerie. The connector and the skill here are the same ones every other host gets; nothing is written twice.

## Muse (the agent)

Ask Muse for a custom connector and give it one of these. Either way the key goes into Muse's Secure Credentials Store through its own prompt, never into the chat.

- **MCP server:** `https://menagerie.fyi/mcp`. Muse builds a bridge with the MCP SDK over Streamable HTTP and completes OAuth on first use. Nothing to store.
- **REST API:** OpenAPI document `https://menagerie.fyi/openapi.yaml`, base URL `https://menagerie.fyi/api`, bearer auth. Create a personal token at https://menagerie.fyi/settings with the scopes you want (`read` and `write:collections` cover saving and listing) and store it as the credential `MENAGERIE_TOKEN`. Tell Muse to list the operations before it writes anything; the destructive ones are `deleteCollection`, `removeItem`, `removeItems`, `grant` to public, and `revoke` all.

## Muse Code

Copy or link `skill/` (the `menagerie` skill, one `SKILL.md`) into the skills folder Muse Code reads. It is the same file as `agents/claude/skills/menagerie/SKILL.md`, also served at `https://menagerie.fyi/skill.md`.
