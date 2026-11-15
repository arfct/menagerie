# Permanent operations leave the MCP, and the confirmation gate goes

_Draft issue for [plan 62](../62-review-and-next-steps.md), phase 1, item 1.3. Not filed. Labels (proposed): security, mcp. Citations follow plan 62; code is `file:line` at 629cd78._

## Problem

Five tools stop with `input_required`: `delete_collection` (always), `remove_item` and `remove_items` (on shared collections), `grant` (making a collection public) and `revoke` (removing all access). The gate passes on a plain `confirm: true` or on the signed `requestState` the server hands back (`worker/src/mcp/server.ts:116`, `worker/src/mcp/tools.ts:47-82`). Both are produced by the agent, so an agent following instructions hidden in a page or note passes either. The server implements no elicitation; only a comment names it.

## Decision

Plan 62 decision 4: agents cannot do permanent operations. Deletes and removals go to Recently deleted (item 2.7); making public does not ask; what cannot be undone is done in the web app only.

## Proposed change

1. `revoke` with `all: true` leaves the MCP. It stays in the API for the web app, with no `x-mcp-tool`.
2. The purge from Recently deleted and account deletion get no `x-mcp-tool` when they are built.
3. `delete_collection`, `remove_item`, and `remove_items` move to Recently deleted (depends on 2.7) and lose their gate; `grant` to public loses its gate.
4. `needsConfirmation`, `requestStateFor`, `requestStateValid`, the `confirm` spec extension, and the `confirm` and `requestState` arguments are removed. Plan 06's confirmation paragraphs are rewritten to say which operations are web-only and why.

## Exit test

```sh
cd worker && npx vitest run tests/mcp-confirm.test.ts
```

The test (new) covers: `tools/list` names no tool whose operation is permanent (an allow-list in the test); `revoke` with `all: true` over MCP is refused as an unknown argument; `delete_collection` over MCP moves the collection to Recently deleted, and a restore brings it back.

## Not in this issue

Recently deleted itself (item 2.7). The tool surface (phase 3).
