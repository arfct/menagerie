# Production hardening: one host, HSTS, fail closed, generic errors, hashed link tokens

_Draft issue for [plan 62](../62-review-and-next-steps.md), phase 1, item 1.8. Not filed. Labels (proposed): security, ops. Citations follow plan 62: `IR` is the independent review, `DC` the design review, `ZO` the zoom-out review, `A` to `F` the drift batches; code is `file:line` at 629cd78. Every number is a proposal unless it is cited._

## Problem

Several small gaps, each cheap, that together mean production has no second line.

## Evidence

- `https://collections.arfct.workers.dev/` and `/api/health` answer 200, outside the zone's rules (IR:102); `worker/wrangler.jsonc:23` sets `workers_dev: true`.
- No `Strict-Transport-Security` header; the CSP allows `script-src 'unsafe-inline'` (IR:103).
- `SESSION_SECRET ?? "unset"` signs OAuth consent forms and MCP request state with a known string if the secret is ever missing (IR:109).
- `api.onError` returns `err.message` to the caller (`worker/src/api/index.ts:88-91`) (IR:110).
- Link tokens are stored in clear and compared with `===` (`worker/src/access/roleFor.ts:74-75`); invite and session tokens are hashed (IR:108).
- A magic link is consumed by a GET, so a mail scanner can use it up (IR:111).

## Needs a decision first

None.

## Proposed change

1. `workers_dev: false` for the app Worker (the render origin keeps its own host).
2. HSTS at the zone.
3. A request that needs `SESSION_SECRET` fails when it is unset, and signs nothing.
4. 500s return a generic body and an id; the message goes to the log.
5. Link tokens are stored hashed; a migration hashes the existing ones so current links keep working.
6. A magic link opens a page with a button that posts, so a GET consumes nothing.
7. The inline-script allowance in the CSP is listed for a later issue if it cannot be removed here.

## Exit test

```sh
curl -s -o /dev/null -w "%{http_code}\n" https://collections.arfct.workers.dev/api/health   # 404
curl -sI https://menagerie.fyi/ | grep -i strict-transport-security                          # present
cd worker && npx vitest run tests/hardening.test.ts
```

The test (new): with no `SESSION_SECRET` the consent route answers 500 and signs nothing; a thrown error's message is absent from the response body; a link token is not found by its clear value in `link_token`; a GET of `/l/<token>` leaves the token unused.

## Not in this issue

A restore drill, pruning, and alerts (phase 6). Removing `'unsafe-inline'` if it needs a build change.
