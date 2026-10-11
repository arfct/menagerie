# One vocabulary: Menagerie's terms as an overlay on schema.org, readable by agents

_Plan 43. 2026-10-11. Proposed. Siblings: [18](18-type-catalog.md) (the catalog and `list_types`), [42](42-every-type-in-the-gallery.md) (the types this vocabulary describes), [06](06-agents-and-mcp.md) (what an agent reads), [13](13-editors-and-renderers.md) (the registry)._

## Summary

Menagerie's own types (palettes, marbles, prompts) are stored in formats only Menagerie reads, and the file types plan 42 added (GPX, vCard, fonts) put files at the center where a record would serve better. This plan moves every type Menagerie owns to JSON-LD and defines the terms schema.org lacks in one vocabulary, `spec/vocab/menagerie.jsonld`, written in schema.org's own structure: classes with `rdfs:subClassOf`, properties with `schema:domainIncludes` and `schema:rangeIncludes`, enumerations as subclasses of `schema:Enumeration`. Every term extends a schema.org term, so a reader that knows only schema.org still reads a palette as a CreativeWork and a wine as a Product. One JSON-LD context makes the overlay read as schema.org with more words, the vocabulary is served at `menagerie.fyi/ns/<Term>` as schema.org serves its own, and agents get the same thing through two new tools: what types exist, and the schema of one, before they write it.

## The overlay

### Where it lives

`spec/vocab/` is the vocabulary's home, beside the OpenAPI document and the catalog, because all three are the product's contract:

| File | What it holds |
|---|---|
| `menagerie.jsonld` | The terms, in schema.org's structure. Hand-written; the source of truth for meaning. |
| `context.jsonld` (generated) | The JSON-LD context a body names: schema.org as `@vocab`, each Menagerie term mapped to its `https://menagerie.fyi/ns/` IRI. |
| `schemaorg.jsonld` (generated, pinned) | The slice of schema.org the catalog uses: every class in the catalog's `parents` table and every property named in a `card` or a type's shape, with label, comment, domain, and range, from a pinned schema.org release. Vendored so the build and agent answers never fetch schema.org. |
| `index.js` | `term(id)`, `classChain(type)`, `propertiesOf(type)`, `shapeOf(type)`: the vocabulary read with inheritance, as `spec/catalog/index.js` reads the catalog. |

`npm run build -w spec` generates the context and the schema.org slice (from a schema.org release file named by version in `spec/vocab/SCHEMAORG_VERSION`), the way it generates `spec/generated/`. The catalog and the vocabulary stay two files on purpose: the vocabulary says what a term means and is shared outward; the catalog says how the product shows and identifies a type (labels, icons, marks, display, identity schemes) and is product policy.

### Rules for a term

1. **Reuse before minting.** A schema.org property whose meaning fits is used even when its declared domain is another class; schema.org's domains are "includes", not limits. A prompt's markdown is `schema:text`, its tags `schema:keywords`, a route's length `schema:distance`, a wine's producer `schema:manufacturer`. Minted only where the meaning differs: a prompt's `intendedModel` (schema's `model` means a product's model number).
2. **Every class extends a schema.org class.** `rdfs:subClassOf` names its schema.org parent, so the catalog's ancestry, `sameType`, and typed collections work across the overlay with no special case.
3. **Enumerations are schema.org enumerations.** `MarbleStyle`, `PromptKind`, `TypefaceClassification` are subclasses of `schema:Enumeration` with members as instances, as `schema:DayOfWeek` is.
4. **Names never collide with schema.org.** The build checks every term against the pinned schema.org slice's full term list and fails on a clash; a term schema.org later adds with the same meaning is retired in our vocabulary by `schema:supersededBy`, as schema.org itself retires terms.
5. **Terms are additive.** A term, once an agent can write it, is never renamed; it is superseded.

### What a body looks like

```json
{
  "@context": "https://menagerie.fyi/ns/context.jsonld",
  "@type": "Palette",
  "name": "Herbarium",
  "colors": [{ "@type": "Color", "colorValue": "#1f5a3f", "name": "Forest" }, { "@type": "Color", "colorValue": "#eceee4", "name": "Paper" }]
}
```

The context maps `Palette`, `colors`, and `colorValue` to `https://menagerie.fyi/ns/…` and everything else to schema.org, so a body reads as schema.org with more words and a JSON-LD processor expands it correctly. Stored as `application/ld+json` with subtype `Palette`, like every other JSON-LD thing; the store already writes JSON as canonical JSON (`canonicalJson` in `entities/store.ts`), so hash identity holds whatever key order a client sends.

### The terms (draft in `spec/vocab/menagerie.jsonld`)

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

Enumerations: `MarbleStyle` (Swirl, Catseye, Ribbon), `PromptKind` (System, User, Skill, Agent), `TypefaceClassification` (Serif, SansSerif, Monospace, Display, Script).

Not in the vocabulary: keyboard layouts, mail filters, and search descriptions. Plan 42 built renderers for them as files; they are taken out of the Gallery and the Add flow (proposal 6 below) and keep their media types until someone asks for them.

## Agents: what types exist, and the schema of one

Today `list_types` (`GET /types`, `collections://types`) returns each type's name, ancestors, card fields, and identifier schemes. It says nothing about the shape of a body, so an agent learns a palette's format from a failed write. Two additions:

- **`list_types` gains, per type, `media_type` and `subtype` to write, `makeable` (whether the product can make one), `schema_url` (the type's `menagerie.fyi/ns` or schema.org page), and a one-line `shape` summary** ("name, colors[]: {colorValue, name}"). Enough to choose a type and see roughly what it takes, in one call.
- **`get_type_schema`** (`GET /types/{type}`, MCP tool `get_type_schema`, resource template `collections://types/{type}`), answering for any type in the catalog, ours or schema.org's:
  - `type`, `media_type`, `subtype`, the class chain (`Palette → CreativeWork → Thing`), and the identifier schemes from the catalog;
  - `properties`: for each property the type reads, its `name`, `label`, `comment`, `range` (with enumeration members inline), `source` (`menagerie` or `schema.org`), and whether it is `required` or `recommended` for this type (the catalog's `card` fields are recommended; a type's own shape names what is required);
  - `json_schema`: the same as a JSON Schema (draft 2020-12), so an agent's client can validate before writing, and the server validates with the same document;
  - `example`: one valid body, stored in the catalog entry;
  - `context`: the context URL to put in `@context`.

The descriptions on `add_items`, `create_entity`, and the `import_from` prompt change from "read `GET /types` before adding a type for the first time" to "call `get_type_schema` for the type before writing it". The skill in `agents/claude/skills/menagerie/SKILL.md` says the same.

**Validation from the same schema.** `create_entity` and `add_items` validate a body whose subtype has a Menagerie shape against `json_schema` and answer a failure with the property, the expected range, and the example, the way `checkAlias` teaches identifier mistakes (plan 18). schema.org types are not validated beyond being JSON-LD: their shapes are loose by design, and a page's real JSON-LD must still be accepted as it is.

## Steps

1. **Vocabulary and its tools.** `menagerie.jsonld` (drafted), `SCHEMAORG_VERSION`, the build that generates `context.jsonld` and `schemaorg.jsonld`, `spec/vocab/index.js` with tests: every class reaches a schema.org class, every property's domain and range resolve, no name collides with schema.org, enumerations have members.
2. **The catalog on the vocabulary.** Catalog entries for the new subtypes (`Palette`, `Marble`, `Prompt`, `Typeface`, `Contact`, `Route`, `Wine`) keyed by subtype under `application/ld+json`, parents read from the vocabulary's `rdfs:subClassOf` rather than repeated; `shape` and `example` on each entry; `validate()` checks a catalog parent agrees with the vocabulary.
3. **Agents.** `list_types` fields; `GET /types/{type}` with `json_schema`; the MCP tool and resource template; validation on write with teaching errors; spec, generated tools, skill, `/llms.txt`.
4. **The public vocabulary.** `menagerie.fyi/ns` (an index of terms) and `menagerie.fyi/ns/<Term>` (a page per term with its comment, parent, properties, and examples, as schema.org's term pages are; `application/ld+json` by content negotiation), and `/ns/context.jsonld` with a long cache and CORS open. Served by the Worker from the generated files.
5. **Types move.**
   - **Palette, marble, prompt** store as JSON-LD; their renderers read both shapes for one release (as `page.js` reads `text/uri-list`), resolvers and makers write the new one, and the server keeps accepting the old media types from older clients by converting them on write.
   - **Contact** becomes `Contact`; storage mode becomes chosen by subtype, so `Contact` is personal while `Person` stays global (`typeFor` already takes the subtype; the registry lists `Contact`).
   - **Typeface** is a link: Google Fonts specimen URLs and foundry pages resolve to a `Typeface` (Google Fonts by family name with no key, from the specimen page's metadata; foundry pages from the snapshot by host), drawn by its specimen picture, with a live specimen only for Google Fonts, whose faces load from `fonts.gstatic.com` (CSP `font-src` and `style-src` gain Google's hosts). Font file upload is removed.
   - **Route** is a link: AllTrails, Strava, Komoot, and Gaia pages resolve to a `Route` from the snapshot, with distance and climb where the page's metadata gives them. GPX stays readable by `map.js` for agents and old rows; the Add flow stops offering it.
6. **Downplay files.** The Gallery's dimmed set and the Add flow's file picker drop keyboard, mail filter, search, and the config types; their renderers stay registered so old rows draw.

## What this is not

- Not an RDF store. Bodies are JSON-LD documents; nothing is expanded or queried as triples. The context exists so the documents are correct JSON-LD for anyone who does.
- Not a submission to schema.org. If a term earns it (`Typeface` is the likely one), proposing it through schema.org's process is a later choice.
- Not validation of schema.org types: a page's own JSON-LD is accepted as the page wrote it.

## Steelman: keep the custom formats

A palette as text is one color per line, readable in any editor, pasteable, and diffable; JSON-LD wraps it in braces nobody needs. Against: nothing outside Menagerie reads `text/vnd.menagerie.colors`, so readability buys little; the custom formats each need their own parser, subtitle logic, and agent instructions, which the catalog already provides for JSON-LD; and the paste path stays, since the resolver turns pasted colors into a body.

## Calibration

- **Certain.** JSON-LD contexts can map unprefixed terms to two namespaces; the store canonicalizes JSON, so identity by hash survives the move; the catalog's inheritance and the agents' catalog tools extend without new mechanisms.
- **Gray.** The namespace: `menagerie.fyi/ns` ties the vocabulary to the product; a neutral home (an Artifact domain) would let itty-bitty share it. This plan uses `menagerie.fyi/ns/` and keeps every term an IRI, so moving later is a context change plus `owl:sameAs`, not a data migration. Whether `required` should be enforced or only reported for one release.
- **Not verified.** That Google Fonts specimen pages carry the family's designer and category in their metadata without the Developer API; that AllTrails and Strava pages give distance and climb to the snapshot (both wall some pages; the Netlify fetcher may be needed).

## Reopens when

A term needs to change meaning. schema.org adds a class for one of ours. A second product wants the vocabulary. An agent's write fails in a way the schema did not predict.

One vocabulary, in schema.org's shape, read the same way by the product, the public, and every agent.
