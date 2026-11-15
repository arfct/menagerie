# A link viewer can load the bytes and pictures of a shared collection

_Draft issue for [plan 62](../62-review-and-next-steps.md), phase 2, item 2.4. Not filed. Labels (proposed): sharing, bug. Citations follow plan 62: `IR` is the independent review, `DC` the design review, `ZO` the zoom-out review, `A` to `F` the drift batches; code is `file:line` at 629cd78. Every number is a proposal unless it is cited._

## Problem

Opening a collection through its share link works for small JSON things and public records. Uploaded images, drawn covers, fonts, and any body over 64 KB fail to load, because the bytes and preview routes do not carry the link. This is the case plan 01 names as success: a link that opens for someone who never signed in.

## Evidence

- `worker/tests/collections.test.ts:59`: "a link is not carried on the bytes URL", after which the test checks bytes only for a person grant (IR:164).
- `GET /entities/{id}/bytes` and `/preview` call `canSeeEntity` with `visibleThroughCollection`, which calls `collectionRole` with no link token (`worker/src/collections/store.ts:953-966`) (IR:164).
- The page fetches `/api/entities/${id}/bytes` (`worker/app/components/Renderer.tsx:130,137`) (IR:164).
- Not reproduced live (IR:164, IR:217).

## Needs a decision first

None.

## Proposed change

1. The bytes and preview routes read the `lk_<collection id>` cookie, or a `?token=` scoped to the item's collection, and pass it to `collectionRole`.
2. The render origin's frame gets the same token for the bytes it fetches.
3. The token grants only the things in that collection.

## Exit test

```sh
cd worker && npx vitest run tests/link-viewer-bytes.test.ts
```

The test (new): a signed-out caller with a collection's link token gets 200 for an uploaded image's bytes and preview in that collection, and 404 for a thing in another collection of the same owner. Then by hand, signed out, on production: a link-shared collection with an uploaded image draws it.

## Not in this issue

The browser test for the same flow (phase 4, item 4.5).
