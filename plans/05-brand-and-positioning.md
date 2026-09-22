# Brand, domain, and positioning

_Plan 05 of 06. 2026-09-21. Siblings: [01](01-intent-and-strategy.md), [02](02-technical.md), [03](03-social-fabric.md), [04](04-entity-types.md), [06](06-agents-and-mcp.md)._

## Summary

The product is called Collections and lives at `collections.fyi`, registered 2026-09-22 through Porkbun after a check on 2026-09-20 found it free at $8.47 the first year and $16.90 renewal ([naming.md](../naming.md), [check log](../domain-availability.md)). It is a project of the Artifact Creative Foundation: open source, non-commercial, friends-first. It promises portability and refuses ads, growth loops, engagement optimization, and public discovery in v1. User content renders from a second registrable domain that still needs a name.

## The brand is the promises a link keeps

For a foundation project, name, domain, and positioning are one decision about promises, not three about appeal. **Every entity and collection can leave**: export is a tool, and any item exports to a link that renders with no server.

## Name

Collections in prose; the domain said in full only where someone types it. A common noun reads generically, which is accurate here. The folder stays `brooklyn`; the URI scheme follows `collections.fyi`. No UI copy spells out "for your information"; the TLD carries that meaning or it does not.

itty-bitty, an earlier tool from the same org, contributes two things: a class of renderers keyed by media type, shared through one registry, and the ephemeral link format. The nod is one attribution line beside the Foundation's. Not a rename, not co-branding.

## Promises and refusals

Promises: export is a tool (JSON, GeoJSON, KML, CSV, native formats, ephemeral link); the API is the product; import takes formats that already exist; the product states what it logs for shared pages ([02](02-technical.md)).

Refusals: ads; growth loops (invites are pending grants, no referral reward, contact import only when asked); engagement optimization (reverse-chronological feed, digest notifications); public discovery in v1.

No pricing, because nothing is sold. No growth targets.

## Four types, unranked in copy

Places, recipes, colors, setups. Positioning copy names them together. Build order is [04](04-entity-types.md)'s.

## Friends-first

A person arrives holding a collection sent by someone they know. No explore page, no trending list. The front page describes what the visitor was sent and points to the repository.

## Domains

The API and MCP server live on subdomains of `collections.fyi`. User content renders from a separate registrable domain ([02](02-technical.md) says why a subdomain is not enough). That domain reads as a render origin, not a product, costs under $70 a year, and carries no personal name. Unchecked candidates: `rendered.fyi`, `inflated.fyi`, `usercontent.fyi`. Holding `entities.fyi` defensively is the owner's call at $5.66 a year.

## Microformats

Decided 2026-09-21: h-feed and h-entry on every public and link-shared collection page, with a parser test in the build. View-source on a collection returns the collection.

## Copy rules

1. Name the object, not the feeling. Save, Add to list, Copy link. No praise, no exclamation marks.
2. Say who can see it whenever that changes: Private, Link, Friends, Public.
3. No urgency. Notifications state what happened and stop.

## Launch

The repository is public under the Foundation with a license; `collections.fyi` serves one collection with h-entry markup; one import bridge round-trips; one entity exports to an ephemeral link that renders. The README is the announcement.

## Steelman

A wedge-shaped name (`shortlist.place`, $18.02 flat) is understood faster. It assumes a cold arrival that friends-first removes, and it has to survive four types on day one.

## Calibration

Gray: whether `.fyi` carries meaning; whether a common noun works as a name; whether places and setups export to an ephemeral link without loss (recipes and colors have renderers today). Certain: `collections.fyi` is registered as of 2026-09-22, per the .fyi registry's RDAP record, registrar Porkbun.

## Reopens when

Any naming.md condition fires. The Foundation's stance changes. Public discovery enters scope. A v1 type cannot export losslessly. The render origin is registered, and its name is recorded in naming.md.

Name the render origin, add the two attribution lines, mark up collection pages, hold copy to the three rules.
