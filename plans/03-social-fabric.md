# Social fabric: people, edges, grants, agents

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): passkeys were not selected ([07](07-implementation.md), decision 6); the follow edge was removed ([26](26-friends-and-notifications.md)) and a friend is now one person's act with no request ([48](48-friends-as-a-group.md))._

_As built (#226): a collection's link key is stored as a SHA-256 hash with a sealed copy for the owner's share sheet (migration 0024), and a magic link opens a page whose button posts; a GET uses nothing up._

_Plan 03 of 06. 2026-09-21, amended 2026-09-22: notifications are written in the request, not by a Person Durable Object ([07](07-implementation.md), decision 7). Siblings: [01](01-intent-and-strategy.md), [02](02-technical.md), [04](04-entity-types.md), [05](05-brand-and-positioning.md), [06](06-agents-and-mcp.md). Source: distillation, "Social infrastructure" and "Auth and ACL for agents"._

## Summary

One Person row owns everything; auth providers attach to it. Three edges and Groups form the graph. Access is a list of grants evaluated as the highest matching role, with block overriding everything. Sharing, feed, and notifications are reads and writes on those tables. Agents hold tokens scoped to a person and appear in the log as "via client". Phone auth is costed and deferred from v1 by the owner's decision. The layer lives in this deployment, partitioned for extraction.

## The layer is plumbing for sharing

The distillation rejects both a hosted identity platform and link-only sharing, calls this layer plumbing rather than a social network, and then specifies a feed, notifications, follows, friends, groups, and blocks. The thesis: fifteen tables and one function, with every visible feature a projection of them.

## Identity

`Person(id, handle, display_name, avatar, bio, created_at, deleted_at)`. Handles are unique and changeable; `HandleRedirect` keeps old URLs resolving. `AuthIdentity(person_id, provider, subject, email)` holds Sign in with Apple, Sign in with Google, and email by magic link or passkey (`PasskeyCredential`). No password column. A new identity whose verified email (Google's and Apple's verified claim, or a magic link's own address) is already on exactly one person's account joins that account, so Google and email sign-in with one address reach one person. Apple's private relay addresses (`@privaterelay.appleid.com`) are never matched; an Apple sign-in that shares a real address is. Ownership references `person_id`, never a provider.

## Graph

`Edge(from, to, kind)` with `follow` (one-way), `friend_request`, `friend` (stored as two rows after accept; since [48](48-friends-as-a-group.md), one row is one person adding another to their Friends, and `friend_request` is gone), `block` (one-way; deletes every other edge between the two and hides each from the other everywhere). `Group(id, owner, name, members_can_add)` and `GroupMember` make a share target.

## Access

`Grant(resource_kind, resource_id, principal_kind, principal_id, role)`. Principals: `person`, `group`, `friends` (evaluated at read), `link` (the resource's regenerable token), `public`. Roles ordered `view < comment < edit < admin`.

`roleFor(viewer, resource)`: owner returns `admin`; a block in either direction returns none; otherwise the highest matching grant. Proposed 2026-09-28 ([08](08-design-notes-review.md), item 5), not built: a `contribute` role between `comment` and `edit` that adds items and changes or removes only the viewer's own, for group lists. Presets are grant lists: Private is none, Link is `(link, view)`, Public is `(public, view)`. Items inherit; annotations never exceed the collection's ACL; aggregates hold no grants and show what the viewer's grants already reveal. Public is indexable at a canonical URL; link is `noindex`; narrower requires sign-in.

## Sharing, activity, notifications

The share sheet writes grants. Invite by email writes `PendingGrant`, converted on sign-up. `AccessRequest` lets a viewer ask for `edit` or a link holder ask for a named grant. `Activity(resource, actor, via_client_id, verb, target, at)` takes one row per change; the feed is a reverse-chronological read of it filtered by `roleFor`; `Notification(person_id, activity_seq, read_at)` is written by the same request that writes the Activity row and delivered in-app, with email or push as a digest. There is no Person Durable Object; plan 02's three objects are the full list.

## Safety

Block, `Report`, delete anything owned. Account deletion hard-deletes owned collections and annotations, tombstones comments on others' lists, deletes every row naming the person, releases the handle. Rate limits on invites and comments per person, stricter per agent token; values not fixed here. Logging follows the proposal in [02](02-technical.md): no token, referer, or geolocation for shared pages.

## Agents

`OAuthClient(id, name)` and `OAuthToken(id, client_id, person_id, scopes, expires_at, revoked_at)`. Scopes `read`, `write:collections`, `write:social`, `share`. `roleFor` takes the person from the token and nothing else, so an agent sees what the person sees. Every write carries `via_client_id`. Tokens revoke per client. The consent screen and tool surface are [06](06-agents-and-mcp.md)'s.

## Phone auth: costed, deferred

Decided 2026-09-21: not in v1. Prices read from vendor pages that day.

| Vendor | Price | Unit | Source |
| --- | --- | --- | --- |
| Twilio Verify | $0.05 + $0.0083 SMS (US) + $0.0035 to $0.005 carrier | per successful verification plus per SMS | [pricing](https://www.twilio.com/en-us/verify/pricing), [US SMS](https://www.twilio.com/en-us/sms/pricing/us) |
| Firebase / Identity Platform | $0.01 (US, CA); first 10/day free; Blaze plan | per SMS | [pricing](https://cloud.google.com/identity-platform/pricing) |
| Clerk | $0.01 (US, CA); paid plan | per SMS | [pricing](https://clerk.com/pricing) |
| Vonage Verify | EUR 0.052 / $0.06084 plus messaging | per successful verification | [pricing](https://www.vonage.com/communications-apis/verify/pricing/) |
| Supabase | none stated; provider bills SMS | provider's | [docs](https://supabase.com/docs/guides/auth/phone-login) |
| Auth0 | unknown; routes through the customer's Twilio | Twilio's | [docs](https://auth0.com/docs/authenticate/passwordless/authentication-methods/sms-otp) |
| AWS SNS / Cognito | unknown; US base shown only in a per-carrier tool | per segment | [pricing](https://aws.amazon.com/sns/sms-pricing/) |

A US signup with one SMS costs $0.01 on raw SMS and $0.0618 to $0.0633 on Twilio Verify; Apple, Google, and email cost $0.00 per sign-in. SMS pumping bills the sender whether or not anyone signs up. If phone auth is added later: Turnstile, a country allowlist, a per-person rate limit, provider chosen on the measured signup country mix.

## The extraction seam

Moving: Person, HandleRedirect, AuthIdentity, PasskeyCredential, Edge, Group, GroupMember, Grant, PendingGrant, AccessRequest, Activity, Notification, Report, OAuthClient, OAuthToken, and the `/auth`, `/oauth`, `/me`, `/people`, `/edges`, `/groups`, `/grants`, `/invites`, `/requests`, `/feed`, `/notifications`, `/reports` routes. Staying: Entity, Relation, and the entity tables. Rules in force now: grants address resources by `(kind, id)`, not a foreign key; no query joins a moving table to a staying one; the product calls `roleFor` and `record` through one module, which becomes a service binding; the moving side renders a resource through a `describe(kind, id)` callback.

## Steelman: a hosted identity platform

Firebase, Clerk, Auth0, or Supabase ship every provider with abuse handling tuned. It assumes identity is not a seam anyone will move. The owner decided to design for extraction, so Person must be a table this project owns, and the agents' OAuth server must be the one that issues product sessions.

## Calibration

Gray: `friends` evaluated at read versus materialized; tombstone versus delete for comments; whether a block hides public collections from a logged-out blocked person (it cannot). Certain: block is checked before any grant is honored.

## Reopens when

Agents need their own identity (adds a principal kind). A measured signup cohort cannot use Apple, Google, or email. Grant evaluation becomes a measurable share of latency. An adjacent tool asks to consume this layer.

Every visible sharing feature is a projection of fifteen tables and one function, so adding a feature means adding a read, not a permission system.
