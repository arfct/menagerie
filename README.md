# Menagerie

Keep things, make lists, share them. A store of typed things that people collect into ordered lists, annotate, rank, and share. Agents connect over MCP as clients of the same API.

A project of [Artifact](https://github.com/arfct). Open source under the MIT license, non-commercial, friends-first. Renderers and the ephemeral link format come from [itty-bitty](https://github.com/arfct/itty-bitty).

The plans in [`plans/`](plans/00-summary.md) hold every decision. [`plans/07-implementation.md`](plans/07-implementation.md) is the build order.

## Layout

- `worker/`: the product Worker: API, web UI, and MCP server. TanStack Start on Cloudflare Workers, D1, R2.
- `render/`: the render origin, a separate deployment that serves renderer scripts inside a sandboxed iframe.
- `spec/`: the OpenAPI document. Types, validation, the UI client, and the MCP tool list are generated from it.
- `renderers/`: the renderer registry and scripts, shared with the render origin.
- `extension/`: the browser extension, one Manifest V3 source built for Chrome and Safari.
- `apple/`: the iOS app with its share extension and Safari web extension, generated with XcodeGen.
- `android/`: the Android app with its share target, built with Gradle.
- `agents/`: how agent hosts connect: the ChatGPT app submission, the Claude Code plugin and skill, the Gemini extension.
- `brand/`: the mark as SVG and the script that renders every platform's icons from it.

The last five are laid out and planned in [`plans/14-apps-and-extensions.md`](plans/14-apps-and-extensions.md); the web product does not depend on them.

## Develop

```
npm install
npm run typecheck
npm test
npm run dev
```

Copy `worker/.dev.vars.example` to `worker/.dev.vars` for sign-in and Places keys; it also enables the localhost-only dev sign-in. Copy `render/.dev.vars.example` to `render/.dev.vars` so the render frame may be embedded from localhost. Local D1 and R2 need no account. Run `npm run dev -w render` alongside for previews and the map.

## Agents

The MCP server is at `/mcp` (Streamable HTTP, protocol 2026-07-28 with fallback). Connect with a personal token from Settings, or over OAuth 2.1: the host discovers `/.well-known/oauth-protected-resource`, registers by Client ID Metadata Document or RFC 7591, and the person consents to four scopes. `.mcp.json` points Claude Code at a local server.

Settings has an Agents panel with the setup for Claude, ChatGPT and Codex, Gemini, Cursor, VS Code, Muse, and any other client; the same instructions are at `/llms.txt` and at `/mcp` in a browser. Agents also fetch `/skill.md` (the Agent Skills file), `/openapi.yaml`, and `/api/types`, the type catalog with each type's identifiers (plans/18). `claude plugin marketplace add arfct/menagerie && claude plugin install menagerie@menagerie` installs the plugin; `gemini extensions install https://github.com/arfct/menagerie` the Gemini extension. The per-host instructions come from [arfct/agent-connection](https://github.com/arfct/agent-connection); `agents/` holds what is Menagerie's own (plans/14).

## Export

Every collection exports as JSON (with item bytes inline), GeoJSON, KML, CSV, or an ephemeral link that renders on the render origin with no server. Every entity exports as its native bytes or an ephemeral link. Webhooks deliver signed activity rows.

## Deploy

See [docs/deploy.md](docs/deploy.md).
