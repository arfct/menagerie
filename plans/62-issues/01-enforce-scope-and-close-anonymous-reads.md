# Enforce scope from the spec, and close the anonymous reads

_Draft issue for [plan 62](../62-review-and-next-steps.md), phase 1, item 1.1. Not filed. Labels (proposed): security, privacy, api. Citations follow plan 62: `IR` is the independent review, `DC` the design review, `ZO` the zoom-out review, `A` to `F` the drift batches; code is `file:line` at 629cd78. Every number is a proposal unless it is cited._

## Problem

A signed-out caller can page through things people saved, list accounts, spend the Places quota, and use the Worker to fetch pages. The spec scopes these operations to `read`; the code never checks.

## Evidence

- Live, signed out, 2026-11-15: `GET https://menagerie.fyi/api/entities/search?q=a` answers 200 with 50 things and a `next` cursor (28 places, 17 products, 4 films, 1 book); `GET /api/people?q=a` answers 200 with accounts; `POST /api/entities/resolve` answers 200 (IR:99-101).
- `validated()` (`worker/src/api/spec.ts:106-148`) checks params, query, and body, never the scope; 17 operations marked `x-scope: read` mount no `requireScope` (IR:78, IR:140).
- `rateLimitWrites` returns early with no viewer (`worker/src/auth/ratelimit.ts:140`), so anonymous callers are never limited (IR:140).
- `resolveEntity` calls Google Places with the project's key (`worker/src/resolvers/places.ts:296`) and fetches caller-named URLs (IR:140).
- Not verified: whether any of the 50 things is private to a person. The types returned are ones the code treats as public records (IR:70).

## Decision

Decided: plan 62 decision 5. Search, people search, resolve, and lookup need sign-in.

## Proposed change

1. `validated()` reads the generated operation: one marked public allows a signed-out caller; one with a scope needs a viewer holding it. A route can no longer forget.
2. Search, people search, resolve, and lookup need a signed-in viewer, unless decision 5 keeps a narrower anonymous search.
3. Signed-out `GET` stays only for one collection or one thing reached through a grant or a public page.
4. An address-keyed rate limit covers whatever stays anonymous (the limit is to be proposed in the PR).
5. `spec/openapi.yaml` marks each public operation explicitly, and the list of them goes into plan 06.

## Exit test

```sh
for u in '/api/entities/search?q=a' '/api/people?q=a' '/api/lookup?q=a'; do
  curl -s -o /dev/null -w "%{http_code} $u\n" "https://menagerie.fyi$u"   # 401 each
done
curl -s -o /dev/null -w "%{http_code}\n" -X POST -H 'content-type: application/json' \
  -d '{"text":"x"}' https://menagerie.fyi/api/entities/resolve               # 401
cd worker && npx vitest run tests/scope-enforced.test.ts
```

`scope-enforced.test.ts` (new) walks `spec/generated/operations.json` and fails when an operation not marked public answers a signed-out caller with anything but 401.

## Not in this issue

Paste before sign-in (#126), which needs its own narrow resolve and belongs to phase 4. An audit of what production search has already exposed; if a private thing is found, that is an incident, not this issue.
