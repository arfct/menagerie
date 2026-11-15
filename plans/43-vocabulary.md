# One vocabulary: types as an overlay on schema.org, one name space with media types, readable by agents

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): built (steps 1 to 6). The vocabulary also holds `DreamCast`, `Recast`, and `roles`, which [59](59-dreamcast.md) added._

_Plan 43. 2026-10-11. Proposed. Siblings: [18](18-type-catalog.md) (the catalog and `list_types`), [42](42-every-type-in-the-gallery.md) (the types this vocabulary describes), [06](06-agents-and-mcp.md) (what an agent reads), [13](13-editors-and-renderers.md) (the registry)._

## Summary

Menagerie's own types (palettes, marbles, prompts) are stored in formats only Menagerie reads, and the file types plan 42 added (GPX, vCard, fonts) put files at the center where a record would serve better. This plan moves every type Menagerie owns to JSON-LD and defines the terms schema.org lacks in one vocabulary, `spec/vocab/types.json`, written in schema.org's own structure: classes with `rdfs:subClassOf`, properties with `schema:domainIncludes` and `schema:rangeIncludes`, enumerations as subclasses of `schema:Enumeration`. Every term extends a schema.org term, so a reader that knows only schema.org still reads a palette as a CreativeWork and a wine as a Product. The vocabulary lives on a neutral Artifact home, `https://types.artifact.com/`, so itty-bitty and later products share it, and our own media types use the matching vendor tree, `vnd.artifact.*`. The vocabulary also says which media types each class is stored as, which unions the two name spaces: a type is found by its class (`Recipe`, `Palette`) or by its media type (`text/markdown`, `text/vcard`), and agents look either up with one tool before they write.

## The overlay

### Where it lives

`spec/vocab/` is the vocabulary's home, beside the OpenAPI document and the catalog, because all three are the product's contract:

| File | What it holds |
|---|---|
| `types.json` | The terms, in schema.org's structure, and the media types of every class Menagerie stores (ours and schema.org's). Hand-written; the source of truth for meaning. JSON-LD, named `.json` so every bundler and Node import it as JSON. |
| `context.json` (generated) | The JSON-LD context a body names: schema.org as `@vocab`, each Artifact term mapped to its `https://types.artifact.com/` IRI. Served as `context.jsonld`. |
| `schemaorg.json` (generated, pinned) | The slice of schema.org the catalog uses: every core class with its parents, the properties whose domain reaches a class the catalog or overlay names or that a card or shape names, the members of the enumerations they range over, and the names of every schema.org term for the collision check. From the release in `SCHEMAORG_VERSION`, by `npm run vocab:schemaorg -w spec`; committed, so the build and agent answers never fetch schema.org. |
| `index.js` | `term(id)`, `classChain(type)`, `ancestors(type)`, `propertiesOf(type)`, `membersOf(enum)`, `classForMediaType(mt)`, `context()`, `validate()`: the vocabulary read with inheritance, as `spec/catalog/index.js` reads the catalog. |

`spec/catalog/schema.js` joins the two: `findType(name)` by either name, `typeSchema(name)` (what agents read), `checkBody(name, body)` (write problems), `catalogTypes()` (what `list_types` lists), and `validateAgainstVocabulary()`.

`npm run build -w spec` validates the vocabulary and generates the context, the way it generates `spec/generated/`; `npm run check -w spec` fails when the context is stale. The catalog and the vocabulary stay two files on purpose: the vocabulary says what a term means and is shared outward; the catalog says how the product shows and identifies a type (labels, icons, marks, display, identity schemes, `shape` and `example`) and is product policy.

### Where it is served

`https://types.artifact.com/` serves the vocabulary as schema.org serves its own: an index of terms, a page per term at `https://types.artifact.com/<Term>` (comment, parent, properties, media types, examples; `application/ld+json` by content negotiation), and `https://types.artifact.com/context.jsonld` with a long cache and CORS open. The Menagerie Worker answers for the hostname from the generated files; binding the hostname (a Cloudflare custom domain on the `artifact.com` zone) is an owner task. A term's IRI is its page, so the IRIs must resolve before bodies carrying them are public.

### Rules for a term

1. **Reuse before minting.** A schema.org property whose meaning fits is used even when its declared domain is another class; schema.org's domains are "includes", not limits. A prompt's markdown is `schema:text`, its tags `schema:keywords`, a route's length `schema:distance`, a wine's producer `schema:manufacturer`. Minted only where the meaning differs: a prompt's `intendedModel` (schema's `model` means a product's model number).
2. **Every class extends a schema.org class.** `rdfs:subClassOf` names its schema.org parent, so the catalog's ancestry, `sameType`, and typed collections work across the overlay with no special case.
3. **Enumerations are schema.org enumerations.** `MarbleStyle`, `PromptKind`, `TypefaceClassification` are subclasses of `schema:Enumeration` with members as instances, as `schema:DayOfWeek` is.
4. **Names never collide with schema.org.** The build checks every term against the pinned schema.org slice's full term list and fails on a clash; a term schema.org later adds with the same meaning is retired in ours by `schema:supersededBy`, as schema.org retires its own.
5. **Terms are additive.** A term, once an agent can write it, is never renamed; it is superseded.

### One name space: classes and media types

Today a type has two names that do not know each other: a class for JSON-LD things and a media type for the rest. The overlay joins them with one property, `artifact:mediaType`, stated on a class (ours or schema.org's; stating facts about schema.org's classes is what makes it an overlay):

| Media type | Class |
|---|---|
| `application/ld+json` + subtype | the subtype |
| `text/uri-list` | `schema:WebPage` |
| `text/html` | `schema:WebSite` |
| `text/markdown`, `text/plain` | `schema:TextDigitalDocument` |
| `image/*` | `schema:ImageObject` |
| `application/json`, `application/geo+json` | `schema:Dataset` |
| TOML, YAML, INI, shell, CSS | `schema:SoftwareSourceCode` |
| `text/vcard` | `artifact:Contact` |
| `application/gpx+xml` | `artifact:Route` |

A media type belongs to one class; a class may have several media types. So every stored thing has a class, with ancestors and properties, whatever its bytes: a `.vcf` belongs in a People collection, a markdown note is a CreativeWork. The bytes stay as they are; the class is what they mean.

**Our own media types use the Artifact vendor tree.** Palette, marble, and prompt move to JSON-LD, so their `vnd.menagerie.*` media types are stated as `artifact:formerMediaType`: read, never written. Any media type of our own minted later is `application/vnd.artifact.<name>` or `text/vnd.artifact.<name>`, matching the vocabulary's home. Registering with IANA is not required to use the vendor tree and is a later choice.

### What a body looks like

```json
{
  "@context": "https://types.artifact.com/context.jsonld",
  "@type": "Palette",
  "name": "Herbarium",
  "colors": [{ "@type": "Color", "colorValue": "#1f5a3f", "name": "Forest" }, { "@type": "Color", "colorValue": "#eceee4", "name": "Paper" }]
}
```

The context maps `Palette`, `colors`, and `colorValue` to `https://types.artifact.com/…` and everything else to schema.org, so a body reads as schema.org with more words and a JSON-LD processor expands it correctly. Stored as `application/ld+json` with subtype `Palette`, like every other JSON-LD thing; the store already writes JSON as canonical JSON (`canonicalJson` in `entities/store.ts`), so hash identity holds whatever key order a client sends.

### The terms (in `spec/vocab/types.json`)

| Class | Extends | Its own properties | Reuses from schema.org |
|---|---|---|---|
| `Palette` | CreativeWork | `colors` | name, creator, keywords |
| `Color` | StructuredValue | `colorValue` (CSS Color 4) | name |
| `Marble` | VisualArtwork | `baseColor`, `secondColor`, `seed`, `marbleStyle`, `swirlCount` | name |
| `Prompt` | CreativeWork | `promptKind`, `intendedModel` | text, keywords, name |
| `Typeface` | CreativeWork | `typefaceClassification`, `styleCount` | url (specimen page), creator (foundry), publisher (library), license, image |
| `Contact` | Person | none | telephone, email, address, jobTitle, worksFor, url, image |
| `Route` | CreativeWork | `elevationGain`, `elevationLoss`, `activity` | url (the track's page), distance, duration |
| `Wine` | Product | `vintage`, `grapeVariety`, `appellation` | manufacturer, countryOfOrigin, brand |

Enumerations: `MarbleStyle` (Swirl, Catseye, Ribbon), `PromptKind` (System, User, Skill, Agent), `TypefaceClassification` (Serif, SansSerif, Monospace, Display, Script). Vocabulary properties: `mediaType`, `formerMediaType`.

Not classes of their own: keyboard layouts, mail filters, and search descriptions. Plan 42 built renderers for them as files; they leave the Gallery and the Add flow (step 6) and keep their media types until someone asks for them.

## Agents: what types exist, and the schema of one

Today `list_types` (`GET /types`, `menagerie://types`) returns each type's name, ancestors, card fields, and identifier schemes. It says nothing about the shape of a body, so an agent learns a palette's format from a failed write. Two additions:

- **`list_types` lists each type once with both names**: `class` (`artifact:Palette`, `schema:Recipe`), the `media_types` it is stored as (`application/ld+json;<Subtype>` for JSON-LD types), `makeable` (whether the product can make one), `schema_url` (its `types.artifact.com` or schema.org page), and a one-line `shape` ("name, colors[]: {colorValue, name}"). Enough to choose a type and see roughly what it takes, in one call.
- **`get_type_schema`** (`GET /types/{type}`, MCP tool `get_type_schema`, resource template `menagerie://types/{type}`) takes either name: `Recipe`, `Palette`, `artifact:Palette`, `text/markdown`, `application/ld+json;Palette`, or a former media type. It answers for any type in the catalog, ours or schema.org's:
  - `class`, `media_types`, `former_media_types`, the class chain (`Palette → CreativeWork → Thing`), and the identifier schemes from the catalog;
  - `properties`: for each property the type reads, its `name`, `label`, `comment`, `range` (with enumeration members inline), `source` (`artifact` or `schema.org`), and whether it is `required` or `recommended` (the catalog's `card` fields are recommended; a type's own shape names what is required);
  - `json_schema`: the same as a JSON Schema (draft 2020-12), so an agent's client can check a body before writing it, and the server checks with the same document;
  - `example`: one valid body, stored in the catalog entry;
  - `context`: `https://types.artifact.com/context.jsonld` for JSON-LD types; absent for types stored as their own bytes.

  A name with no type answers 404 with the nearest known types, as an unknown subtype does today.

The descriptions on `add_items`, `create_entity`, and the `import_from` prompt change from "read `GET /types` before adding a type for the first time" to "call `get_type_schema` for the type before writing it". The skill in `agents/claude/skills/menagerie/SKILL.md` says the same.

**Write problems are reported, not refused.** `create_entity` and `add_items` check a body whose class has an Artifact shape against its `json_schema`. The write goes through either way; the response carries `problems`, each with the property path, what was expected (the range, or the enumeration's members), what was found, and the type's `schema_url`, the way `warnings` already teach a missing identifier (plan 18). The product's own makers never write a body with problems; a test holds every maker's output to the schema. schema.org types are not checked beyond being JSON-LD: their shapes are loose by design, and a page's real JSON-LD is accepted as it is. Refusing writes is a later choice, made from how often `problems` comes back. (As built 2026-11-15: a body sent as `bytes_base64` is checked too, and `add_items` returns `warnings` per input as `create_entity` does.)

## Steps

1. **Vocabulary and its tools.** `types.json`, `SCHEMAORG_VERSION`, the vendored `schemaorg.json`, the generated `context.json`, `spec/vocab/index.js` with tests: every class reaches a schema.org class; every property's domain and range resolve; no name collides with schema.org; enumerations have members; no media type belongs to two classes. _Built._
2. **The catalog on the vocabulary.** Catalog entries for the new subtypes (`Palette`, `Marble`, `Prompt`, `Typeface`, `Contact`, `Route`, `Wine`) keyed by subtype under `application/ld+json`, parents read from the vocabulary's `rdfs:subClassOf` rather than repeated; `shape` and `example` on each entry; `validate()` checks a catalog parent agrees with the vocabulary and that every media type in the catalog has a class. _Built, with parents still written in the catalog and checked against the vocabulary rather than read from it._
3. **Agents.** `list_types` fields; `GET /types/{type}` taking either name, with `json_schema`; the MCP tool and resource template; `problems` on writes; spec, generated tools, skill, `/llms.txt`. _Built; see below._
4. **The public vocabulary.** The Worker answers `types.artifact.com` from the generated files; the owner binds the hostname. _Built._
5. **Types move.** _Built._
   - **Palette, marble, prompt** store as JSON-LD; their renderers read both shapes for one release (as `page.js` reads `text/uri-list`), resolvers and makers write the new one, and the server keeps accepting the former media types from older clients by converting them on write.
   - **Contact** becomes `Contact`; storage mode becomes chosen by class, so `Contact` is personal while `Person` stays global (`typeFor` already takes the subtype; the registry lists `Contact`).
   - **Typeface** is a link: Google Fonts specimen URLs and foundry pages resolve to a `Typeface` (Google Fonts by family name with no key, from the specimen page's metadata; foundry pages from the snapshot by host), drawn by its specimen picture, with a live specimen only for Google Fonts, whose faces load from `fonts.gstatic.com` (CSP `font-src` and `style-src` gain Google's hosts). Font file upload is removed.
   - **Route** is a link: AllTrails, Strava, Komoot, and Gaia pages resolve to a `Route` from the snapshot, with distance and climb where the page's metadata gives them. GPX stays readable by `map.js` for agents and old rows; the Add flow stops offering it.
6. **Downplay files.** The Gallery's dimmed set and the Add flow's file picker drop keyboard, mail filter, search, and the config types; their renderers stay registered so old rows draw. _Built._

## What the build settled (steps 1 to 3)

- **What to write follows what is drawn.** The vocabulary states where a type is going (a palette is `application/ld+json;Palette`, its old media type former); the product says what it draws today. `findType` takes a `drawable` test, and the Worker answers it from the renderer registry: an Artifact class needs a renderer of its own, a schema.org class is drawn by the generic card. So until palette, marble, prompt, contact, and route renderers read JSON-LD (step 5), `write` for each says its current media type and `get_type_schema` carries a `note` and no JSON Schema; the moment a renderer registers `application/ld+json;Palette`, `write` flips with no other change. Typeface has no drawn form but JSON-LD, so it is written as JSON-LD now and drawn by the generic card.
- **One type, folded.** `list_types` lists a media-type entry under the class that has a JSON-LD entry of its own (vCard under Contact, GPX under Route, the palette and marble types under theirs), so each type appears once. Text, notes, configs, and images stay media-type entries, now with a class (`TextDigitalDocument`, `SoftwareSourceCode`, `ImageObject`).
- **Shapes live in the catalog, meaning in the vocabulary.** A shape lists properties by vocabulary name and which are required; ranges, comments, and enumeration members come from the vocabulary. Nested shapes (a palette's `Color`) are abstract catalog entries and appear in the JSON Schema as `$defs`, without a required `@type`. Every property takes one value or a list, as JSON-LD does, except `ordered` ones, which are lists (and `@list` in the context).
- **Checking is a small interpreter of the schema it writes** (type, enum, anyOf, items, contains, required, properties, `$ref`), in the spec package, so the Worker, tests, and any client check a body the same way without a dependency. Problems carry a JSON Pointer, what was expected in words ("integer", "one of SwirlMarble, CatseyeMarble, RibbonMarble"), what was found, and the schema page. Only Artifact shapes are checked; schema.org bodies pass as they are.
- **The schema.org slice is 385 KB** (830 classes, 512 properties, 77 enumeration members, 3,256 names, from 30.1). Properties used outside their declared domain (a route's `schema:distance`, declared on actions) come in by being named in a card or shape.
- **A media type's slash in the path** is URL-encoded (`/types/text%2Fmarkdown`); the MCP resource template takes it either way.
- **Not done after step 3.** The Worker does not yet check `bytes_base64` JSON-LD bodies, only `body`.

## What the build settled (steps 4 to 6)

- **One hostname check, first.** `types.artifact.com` is a Custom Domain in `wrangler.jsonc`; the Worker's fetch handler looks at the host before anything else, so the app is never served there. "Always Use HTTPS" is off on the zone, so the check itself answers `http://` with a 301 to `https://`, path and query kept. The site serves an index, `/<Term>` as HTML or JSON-LD (`.jsonld` or `Accept`), `/<Term>.schema.json`, `/types.jsonld`, and `/context.jsonld`, with open CORS; schema.org names link to schema.org rather than being served.
- **Convert on write, in one module.** `worker/src/vocab/convert.ts` turns former palette, marble, and prompt bodies into their JSON-LD form in the store, and vCards into a `Contact` on the entity and collection write routes, so a stored row is always the new shape and older clients keep working. Renderers still read both shapes, so rows stored before the move draw unchanged.
- **The vCard is an import, the Contact is the thing.** A vCard is stored as a `Contact` (personal, chosen by class). `GET /types/text%2Fvcard` answers write `ld+json;Contact`. There is no vCard download yet.
- **Typeface and route resolvers take any URL when asked for that type.** On Google Fonts the specimen's og:image is Google's logo, so card and tile draw "Aa" and a specimen in the face. On library hosts (Adobe Fonts, Fontshare, Future Fonts) the site is the `publisher` and `creator` comes only from the page's own JSON-LD; on a foundry's site the site is the `creator`. Route distance stays text in the page's own unit (to 0.1); climb is converted to meters; activity comes from the URL path, then the title, then the page's words, then the site's default.
- **Makers are keyed by registry key.** Palette, marble, and prompt all make `application/ld+json`, so the Gallery opens a maker by `application/ld+json;Palette`, not by media type.
- **Files leave the shelf, not the product.** The Add flow's file picker reads md, txt, json, geojson, html, and vcf; any other text file is `text/plain`. Config, keyboard, mail filter, and search leave the Gallery and the type picker; their renderers stay registered.
- **Not done.** `bytes_base64` JSON-LD bodies are not checked; catalog parents are still written in the catalog and checked against the vocabulary rather than read from it. The hostname went live with the deploy of 2026-10-12; the CI token needed only Zone Read on artifact.com (Workers Routes Write already covered every zone), and a Configuration Rule turns Browser Integrity Check off for the host.

## What this is not

- Not an RDF store. Bodies are JSON-LD documents; nothing is expanded or queried as triples. The context exists so the documents are correct JSON-LD for anyone who does.
- Not a submission to schema.org or an IANA registration. If a term earns it (`Typeface` is the likely one), proposing it is a later choice.
- Not validation of schema.org types: a page's own JSON-LD is accepted as the page wrote it.

## Steelman: keep the custom formats

A palette as text is one color per line, readable in any editor, pasteable, and diffable; JSON-LD wraps it in braces nobody needs. Against: nothing outside Menagerie reads `text/vnd.menagerie.colors`, so readability buys little; the custom formats each need their own parser, subtitle logic, and agent instructions, which the catalog already provides for JSON-LD; and the paste path stays, since the resolver turns pasted colors into a body.

## Calibration

- **Certain.** JSON-LD contexts can map unprefixed terms to two namespaces; the store canonicalizes JSON, so identity by hash survives the move; the catalog's inheritance and the agents' catalog tools extend without new mechanisms.
- **Gray.** Whether one media type to one class holds as types grow (`text/html` is a site here, but an HTML file could be a page); the rule can relax to "first class wins" with a test. When `problems` should become refusals.
- **Not verified.** That Artifact's `artifact.com` zone is on Cloudflare (the binding is the owner's); that Google Fonts specimen pages carry the family's designer and category in their metadata without the Developer API; that AllTrails and Strava pages give distance and climb to the snapshot (both wall some pages; the Netlify fetcher may be needed).

## Reopens when

A term needs to change meaning. schema.org adds a class for one of ours. A second product writes the vocabulary. An agent's write produces `problems` the schema did not predict.

One vocabulary, in schema.org's shape, on a neutral home, found by class or media type, read the same way by the product, the public, and every agent.
