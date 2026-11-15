# The share page must act only on a first-party token from Safari

_Draft issue for [plan 62](../62-review-and-next-steps.md), phase 1, item 1.6. Not filed. Labels (proposed): security, extension. Citations follow plan 62: `IR` is the independent review, `DC` the design review, `ZO` the zoom-out review, `A` to `F` the drift batches; code is `file:line` at 629cd78. Every number is a proposal unless it is cited._

## Problem

Any Safari web extension a person has installed can frame the site and hand `/share` a payload, so it can save into the person's account. Plan 41 says so itself: the guarantee holds for Chrome only.

## Evidence

- `worker/workers/app.ts:39` allows the `safari-web-extension:` scheme, and the bridge accepts any such origin; the first-party token check plan 41 describes is not built (D:71).
- Plan 41 holds Safari to less than Chrome ([41](../41-unified-save.md)).

## Decision

Decided: plan 62 decision 9, build the check.

## Proposed change

1. The share page acts on a payload only when it carries a token the first-party extension obtained through its own OAuth client.
2. A payload from a `safari-web-extension:` origin without a valid token is ignored, and the page shows the signed-out state.
3. Plan 41 gets an amendment note.

## Exit test

```sh
cd worker && npx vitest run tests/host-bridge.test.ts
```

The test (new): a `ready` message from a `safari-web-extension://` origin with no token saves nothing; with a token for the extension's client it saves; with a token for another client it saves nothing. Then by hand on a device: the shipped Safari extension still saves a page.

## Not in this issue

The Chrome bridge. A new release of the Safari extension, if the token is already sent.
