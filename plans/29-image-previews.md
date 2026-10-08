# Image previews: reference the source, keep the hash

_Plan 29. 2026-10-07. Built, deployed, and backfilled 2026-10-07; the backfill route was removed after the run. Siblings: [10](10-urls-layout-structure.md) (Fetching a URL, Images), [13](13-editors-and-renderers.md) (Preview mode, drawn covers), [17](17-fast-by-default.md) (summaries in one batch)._

## Summary

Plan 10 copied every preview image into R2 and served it from `/api/entities/{id}/preview`, never hotlinked. This plan reverses that for images that come from somewhere else. Menagerie is a renderer of image data, not an image host: the URL a thing's data names is stable enough to load directly, and copying it buys little. What the product keeps is a ThumbHash, about 30 bytes per image, that draws a blurred placeholder in the image's colors and shape before the source loads, and stays there if the source never does.

R2 keeps only pictures that exist nowhere else: covers a renderer drew (marbles) and images people uploaded. The 1,446 fetched copies in R2 today get their hashes read from the copy, then are deleted.

## What is stored today

Counted on 2026-10-07 from production:

| | Count | Notes |
|---|---|---|
| Entities | ~2,230 | Not deleted |
| With a stored preview | 1,458 | 1,293 Person, 50 Book, 42 Movie, 31 Product, 18 Place, 12 marble, 12 other |
| Drawn covers | 12 | Marbles, from `PUT /entities/{id}/preview` |
| Fetched copies | 1,446 | Wikimedia Commons, IMDb (`m.media-amazon.com`), and others |
| Uploaded images | 4 | `image/*` entities; their bytes are the thing itself |
| Bucket | 1,468 objects, 549 MB | Within R2's free 10 GB |

Storage costs nothing today. The change is about the model, not the bill.

## Decisions

### The source URL is the preview

A fetched image is never written to R2. The entity row keeps the source URL it came from, and `preview_url` in every response is that URL, sized for a card (see [Sizing](#sizing)). The hosted route `/api/entities/{id}/preview` stays for drawn covers and uploaded images only.

Only `https` sources are kept. An `http` source is tried once as `https`; if that fails, the thing has no preview, as when no image is named.

### The hash is computed once, from the bytes

The Worker still fetches each image once, after the response, to compute the hash. It decodes the image, scales it to 100 pixels or less on the long side, runs `rgbaToThumbHash` from the `thumbhash` package, and stores the result as base64 with the image's width and height. Then the bytes are discarded.

Decoding runs in the Worker, not the Images binding: jSquash's WebAssembly decoders for JPEG and WebP, and plain JavaScript for PNG (`fast-png`) and the first frame of a GIF (`omggif`). At today's volume either is free; at a million new images a month, the binding costs about $500 and WASM about $1 of CPU time. AVIF is decoded only if its decoder fits the bundle; without it, an AVIF source loads with no placeholder.

The fetch follows the [safety rules](#the-fetch) below. A fetch that fails leaves the source URL in place and the hash empty: the image can still load in the browser, it just has no placeholder.

Drawn covers and uploads get a hash too, computed when they are written, so every preview has one.

### What a viewer sees

Every place an image appears, the card, the list thumbnail, the mosaic, and the full item view, draws the hash first as the element's background, then loads the source over it. When the source fails (a 404, a hotlink block, a site that is down), the blur stays. Nothing reports the failure and nothing retries.

Every `<img>` that loads an outside source carries `referrerpolicy="no-referrer"`, so the source sees a request for an image and not which collection asked for it.

The width and height let cards reserve the image's shape before anything loads, so the grid doesn't shift.

### Sizing

Some sources serve originals by default: IMDb's `._V1_.jpg` URLs are often several megabytes. One shared function, `sizedImage(url, width)` in `spec/catalog`, rewrites URLs for hosts that take a size in the URL and leaves every other host as it is. It starts with the hosts in today's data:

- **IMDb and Amazon** (`m.media-amazon.com`): IMDb's `._V1_` URLs get `UX{width}_` after their modifiers, so `._V1_.jpg` becomes `._V1_UX{width}_.jpg` and a crop is scaled after it is cut; a URL that already names a size is left alone. Amazon product images' `._SL{n}_` becomes `._SL{width}_`.
- **Wikimedia Commons** (`commons.wikimedia.org/wiki/Special:FilePath/...`): sets `width`.
- **Commons originals** (`upload.wikimedia.org/wikipedia/commons/…`): go through `Special:FilePath` with a width, which sends back the original when it is narrower than asked.
- **Other Wikipedia uploads** (non-free files under `/wikipedia/en/` and the like, and `thumb.wikimedia.org`): tracking parameters like `utm_source` are dropped; the path stays.
- **Cloudinary** (`res.cloudinary.com`): a `w_` in the first transformation larger than asked comes down; a URL with none gets `c_limit,w_{width}`, which never enlarges.
- **Contentful** (`images.ctfassets.net`): `?w={width}`, unless a smaller width is already asked.

The rewrite happens when a response is serialized, not when the URL is stored, so the stored URL is the source as named and a better rule applies to old rows without a migration. The serializer uses it rather than each client, because the web app, the extension, the native apps, and agents all read `preview_url`. The hash fetch uses the sized URL too, so it downloads a small image.

Cards ask for 640 pixels wide. The full item view uses the same size; a larger variant is a later change if anyone sees it soft.

### Share cards

An item page's `og:image` is its `preview_url`, now the sized source. A collection's `og.png` redirects (302) to its cover's source when the cover is fetched, and keeps drawing drawn covers on the card's paper as it does now. Crawlers follow the redirect.

### The fetch

Because the Worker still fetches once per image, two gaps in today's fetch are fixed in the same change:

1. **Every redirect hop passes the address guard.** Today `fetchWithTimeout` follows redirects itself, so only the first URL is checked against `isInternalHost`. The image fetch uses the hop-by-hop loop that `guardedFetch` in `pages/snapshot.ts` already has; the two share it.
2. **The cap and the deadline cover the body.** Today the 5 MB cap is checked after `arrayBuffer()` has read the whole body, and the 8-second timer stops when headers arrive. The body is read as a stream, counting bytes, and aborted past 5 MB or the deadline.

Before decoding, the Worker reads the image's dimensions from its header and skips anything over 8 megapixels, so a decode can't exhaust the Worker's memory. The leading bytes must match the type the server declared (JPEG, PNG, GIF, WebP, AVIF); anything else is not an image to hash.

## Data and API

Migration `0009_preview_source.sql` adds four nullable columns to `entity`:

| Column | Type | Holds |
|---|---|---|
| `preview_src` | `TEXT` | The `https` source URL, as named |
| `preview_hash` | `TEXT` | ThumbHash, base64 |
| `preview_width` | `INTEGER` | Source width in pixels |
| `preview_height` | `INTEGER` | Source height in pixels |

`preview_key` keeps its meaning: a picture in R2. A row has `preview_src`, or `preview_key`, or neither.

The columns are checked where they are written and in the table:

- `preview_hash` is base64 `TEXT`, not a `BLOB`, because every response carries it as base64 and text reads plainly in queries. A ThumbHash is 17 to 25 bytes, 24 to 36 characters in base64; the column carries `CHECK (length(preview_hash) <= 48)`.
- `preview_src` starts with `https:` and is at most 2,048 characters, which turns away `data:` URLs and long signed URLs; a URL that fails either test gives no preview. The column carries `CHECK (preview_src LIKE 'https:%' AND length(preview_src) <= 2048)`.
- `preview_src` is stored even when it repeats the image named in the body. One column that always holds the source is simpler than a fallback to the body, and it costs about 106 bytes a row (the mean on 2026-10-07).

At about 150 bytes a preview, a million previews add about 150 MB to D1, within the 5 GB included.

In `spec/openapi.yaml`, `Entity` and `Preview` gain `preview_hash`, `preview_width`, and `preview_height` beside `preview_url`. `preview_url` is the sized source when `preview_src` is set, the hosted route when `preview_key` is set or the entity is an image, and null otherwise. Generated types and the MCP tool list follow the spec.

Renderer params (plan 13) gain `preview: { url, hash, width, height }` on `one`, `preview`, and each of `items`, so `card.js` uses the product's sized URL and hash before the image named in the body.

## Migration

One backfill, run once, in three phases. It runs as an owner-only route, `/admin/previews/{phase}` beside the API rather than in it, gated by a `BACKFILL_TOKEN` secret, processing a batch per call, so it uses the production decoder and reads R2 through the binding. The route is removed in the release after.

1. **Hash.** For each row with a `preview_key`: read the object from R2, compute the hash and dimensions, and write them. Then find its source: the image `imageUrlOf` reads from the body, or the link's snapshot. Write `preview_src` when one is found. Drawn covers and uploads get a hash and keep their key.
2. **Verify.** Report counts: rows hashed, rows with a source, rows with neither, and decode failures by type. Nothing changes in this phase.
3. **Delete.** Run only after the owner reads the verify report and says to. For each row with both `preview_src` and `preview_key` under `preview/{id}/card`, where the type is not drawn and the entity is not an image: delete the R2 object and clear `preview_key`. A row whose source couldn't be found keeps its copy, and the report names it.

Expected result: about 1,446 objects and 530 MB deleted, 12 drawn covers and 4 uploads kept, and every preview with a hash.

## Steps

1. **Fetch safety.** Share the hop-by-hop redirect loop; stream the body with the cap and the deadline. Tests: a redirect to an internal host is refused; a body past 5 MB with no `Content-Length` is aborted. This ships on its own first.
2. **Schema.** The migration, the spec fields, generated types.
3. **Sizing.** `sizedImage` in `spec/catalog` with a test per host rule and a test that unknown hosts pass through unchanged.
4. **Hashing.** Header dimensions and the 8-megapixel cap, magic-byte check, WASM decoders, ThumbHash. `fetchPreview` becomes `hashPreview`: it writes `preview_src` and the hash, never R2. The drawn-cover `PUT` and image uploads hash on write. Tests decode fixtures of each format and check the hash round-trips to an image of the right aspect.
5. **Serving.** The serializers in `entities/routes.ts`, `collections/serialize.ts`, and `feed/routes.ts` build `preview_url` from `preview_src` through `sizedImage`; the item `og:image` follows; the collection `og.png` redirects for fetched covers.
6. **Interface.** `EntityImage`, `Thumb`, and the mosaic in `Cover.tsx` draw the hash and reserve the shape; `card.js` reads `params.preview`; `referrerpolicy="no-referrer"` on every outside image. The extension and native apps read the new fields; placeholders there can follow.
7. **Backfill.** Deploy the route, run hash and verify, bring the report to the owner, run delete when told.
8. **Clean up.** Remove the route and the secret. Note the reversal in plan 10's Images section; add this plan to `00-summary.md`.

## Costs

| | Today (~1,500 images) | At 1 million new images a month |
|---|---|---|
| R2 storage | $0 (free tier) | $0: fetched images aren't stored |
| Hashing (Worker CPU) | $0 (included) | About $1 at ~50 ms each |
| D1 for previews (hash, source, size) | ~220 KB | ~150 MB a month, within the included 5 GB |

## Not in this plan

Proxying or caching outside images, Cloudflare's URL resizing, copying avatars from sign-in providers, retrying failed sources or switching to the next image candidate, and changes to the "Change image" picker from plan 10, which keeps offering candidates and now stores the chosen one's URL.

## What the build settled

- **Wikimedia rounds widths up.** Commons serves a fixed set of widths (250, 330, 500, 960, 1280, and so on) and rounds any other request up, so asking for 640 returned 960. `sizedImage` asks for the largest step at or under the width, 500 for a card. Building `/thumb/` paths for `upload.wikimedia.org` failed with a 400 whenever the original was narrower than the width asked, which non-free uploads such as film posters usually are, so that rule only drops tracking parameters.
- **The decoders let go of their memory.** A WebAssembly decoder's memory grows to fit the largest image it has decoded and never shrinks, and this Worker serves every request. JPEG and WebP get a fresh decoder instance per image, and PNG decodes in plain JavaScript, so the garbage collector takes the memory back. The cap is 8 megapixels, not 20: a decode holds the pixels twice (in the decoder and in the copy handed back), and 20 megapixels would be 160 MB against the Worker's 128.
- **Workers have no `ImageData`.** The WebAssembly decoders build their result as one; `images/thumbhash.ts` defines a minimal one when the runtime has none.
- **The backfill route sits beside the API.** Every `/api` route must be an operation in `spec/openapi.yaml`, and a one-off owner tool is not one, so it mounts at `/admin/previews/` in `workers/app.ts` and answers 404 unless the token matches.
- **The page snapshot shares the guarded fetch.** `pages/snapshot.ts` and the preview fetch both use `images/guard.ts`; the snapshot's per-hop timer became one deadline over the whole exchange, body included.
- **The placeholder matches on the server.** The server and the first client render paint the hash's average color; the blurred picture replaces it after hydration, so the HTML matches and a page of forty cards carries no data URLs.
- **Large stored originals hash from their source.** 108 stored copies were originals over 8 megapixels, mostly IMDb portraits, so the hash phase falls back to fetching the sized source when the stored bytes are too large. That also showed IMDb URLs with a crop (`._V1_CR…_.jpg`, 53 in the data) loading at full size; the rule now adds a width after the crop, which IMDb applies in order.
- **The backfill, 2026-10-07.** 1,462 rows hashed from their copies or sources; 1,457 have a hash. The five without one are originals over 8 megapixels on hosts with no size rule (Cloudinary, Contentful, a Wikipedia original, a 9600-pixel type specimen) and one 12-megapixel upload; they load with no placeholder. All 1,446 fetched copies found their source, 40 sampled sources all loaded (71 KB on average at card size), and all 1,446 copies were deleted. R2 keeps the 12 drawn marble covers and the 4 uploads. `BACKFILL_TOKEN` was deleted after the run, so the route answers 404 until it is removed.
- **The last five hashes, and the route's removal.** The five previews the backfill couldn't hash were on hosts with no size rule: Cloudinary, Contentful, and a Commons original now have one, so viewers get them small too (a Cloudinary picture drops from 622 KB to 34 KB, a Contentful one from 329 KB to 9 KB). Those three, a 9600-pixel type specimen, and a 12-megapixel upload were hashed once by hand with the same ThumbHash library and written to the rows, so every preview has a hash. Then `/admin/previews` and its tests were removed (step 8). A new original over 8 megapixels on a host with no size rule still gets no hash; its picture loads with no placeholder.
- **The spec's catalog tests weren't running.** `node --test catalog/` ran one test of sixteen; the script now names the test files.

## Reopens when

A source the product depends on starts blocking hotlinks or rotating URLs, so blurs outnumber images in some type. The answer then is a per-host copy rule, not a return to copying everything.
