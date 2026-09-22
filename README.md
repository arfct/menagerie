# Collections

Keep things, make lists, share them. A store of typed things that people collect into ordered lists, annotate, rank, and share. Agents connect over MCP as clients of the same API.

A project of the [Artifact Creative Foundation](https://github.com/arfct). Open source under the MIT license, non-commercial, friends-first. Renderers and the ephemeral link format come from [itty-bitty](https://github.com/arfct/itty-bitty).

The plans in [`plans/`](plans/00-summary.md) hold every decision. [`plans/07-implementation.md`](plans/07-implementation.md) is the build order.

## Layout

- `worker/`: the product Worker: API, web UI, and MCP server. React Router 7 on Cloudflare Workers, D1, R2.
- `render/`: the render origin, a separate deployment that serves renderer scripts inside a sandboxed iframe.
- `spec/`: the OpenAPI document. Types, validation, the UI client, and the MCP tool list are generated from it.
- `renderers/`: the renderer registry and scripts, shared with the render origin.

## Develop

```
npm install
npm run typecheck
npm test
npm run dev
```

Copy `worker/.dev.vars.example` to `worker/.dev.vars` for sign-in and Places keys. Local D1 and R2 need no account.
