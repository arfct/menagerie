# Intent and strategy: typed things, collected and shared

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): the `status` annotation was replaced by marks ([25](25-marks.md)) and the reaction by the heart ([61](61-hearts.md))._

_Plan 01 of 06. 2026-09-21, amended 2026-09-22 to the entity-plus-relation storage model ([07](07-implementation.md), step 0). Siblings: [02](02-technical.md), [03](03-social-fabric.md), [04](04-entity-types.md), [05](05-brand-and-positioning.md), [06](06-agents-and-mcp.md). Hosting, positioning, social scope, v1 types, and the entity model are the owner's decisions. The success definition is a proposal._

## Summary

A store of typed things that people collect into ordered lists, annotate, rank, and share under an access-control list. Four primitives: Entity, Collection, Annotation, Person. An entity is typed bytes with an identity; its type selects a renderer from a registry, and any entity can be exported on demand as a self-contained link that renders with no server. v1 ships four types: places, recipes, colors, setups. Agents over MCP are clients from day one. Open source, non-commercial, under Artifact, on Cloudflare.

## The product is the model, not the first type

The obvious product is a shared-maps app. The [distillation](../distillation.md) describes it fully and names it the leading wedge. The thesis: **the product is the four-primitive model, and maps is the first type run through it.** A palette, a recipe, a place, and a desk setup are one storage shape with different types, and the code knows that from the first commit.

- Entity: bytes with a media type (schema.org `@type` as sub-type for JSON-LD), a content hash, and external identifiers where the bytes refer to something outside themselves. Rendered by the registry entry for its type.
- Collection: an ordered list of entities with per-item notes. Kinds: hand-ordered, ranked by pairwise comparison, the implicit Saved list, and setup. Stored as an entity of the project's list media type; membership is a `member` relation carrying position and note.
- Annotation: a person's layer on an entity or item: note, status, or one pairwise answer. Stored as a relation row (`status`, `beats`, `comment`, `reaction`) authored by one person. Visibility never exceeds the collection's ACL.
- Person: owner of everything above; the graph hangs off it.

Nothing in the distillation needs a fifth primitive. If one appears, that is a finding to record. Four primitives in the model, two tables in storage: `entity` and `relation`, plus `person` and the social tables ([02](02-technical.md)).

## Two problems hold the difficulty

Dedup. Content hash is exact and free: identical bytes are one entity. Resolvers exist only for types that refer outside their bytes (a place, a product, a re-hosted recipe). Of the four v1 types, only places depends on an external API. Registry mode is set per type ([04](04-entity-types.md)).

Bridges. Store what already exists rather than inventing formats. Export is a tool, and the ephemeral link (a data URL the client can render alone) is the universal one. An agent that reads a foreign format and calls `add_items` is the importer; the project writes resolvers, not scrapers.

Everything else is data entry and permission checks. That is a claim about where bugs will land.

## Agents are clients, not an integration

Every UI action is one API call and one MCP tool. If it cannot be a tool, it does not ship. The API is the product; the OpenAPI document comes first. Agents act as a person with a scope subset, never as themselves ([06](06-agents-and-mcp.md)).

## Four types in v1

Places (maps, restaurants, trails), recipes, colors (palettes, Display P3), setups ("how I set up my home, network, life": an ordered list of hardware, software, and configs with notes). Setups are a collection kind, not an entity type; the entity type they introduce is `product`. Working assumption, per [04](04-entity-types.md). Renderers already exist for recipes and colors. The second wave is undecided; the rubric says film and music.

Not in v1: editing stored entities, cross-person aggregate scores, public discovery, check-ins, reservations, phone auth, agent-owned identities.

## The steelman for building the maps app

Every field is known, the resolver is one external id, the preview is one component. It relies on the second type never coming. Four types ship in v1, so the indirection is cheaper than the migration.

## Calibration

Gray: whether four primitives cover types not yet enumerated, and whether setups hold as a collection kind. Not verified: Google Place ID as a sufficient key. The one certain claim: the decisions at the top are the owner's and are given.

## Success, proposed

A second-wave type ships without changing the primitives, the API shape, or the tool list. Every collection exports in a format another system reads. A shared link renders for someone who has never signed in. An entity exports to an ephemeral link and renders there.

## Reopens when

A use case needs a fifth primitive. The owner commits to places only. The MCP rule fails for one UI action. Hosting or positioning changes.

The first code is the typed entity store and the OpenAPI document; the map comes after.
