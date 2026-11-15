# Friends and notifications: one relationship, one inbox, one link

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): built, then largely replaced: there is no request to accept or decline ([48](48-friends-as-a-group.md)), and the inbox is the bell ([49](49-the-bell.md))._

_Plan 26. 2026-10-07. Proposed, not built. Siblings: [03](03-social-fabric.md) (edges, blocks, the friends grant), [24](24-pages-and-people.md) (the Friends page, invite links for collections), [25](25-marks.md) (friends-visible marks and profiles). Friendship is no longer mutual by request: [48](48-friends-as-a-group.md) makes adding someone to Friends one person's act; the friend link, the counts, and the Share dialog's rows here still stand, with 48's meanings._

## Summary

Plan 03 gave people two relationships: follow, one-way, and friend, symmetric. Plans 24 and 25 make friendship the one that matters: it unlocks the friends grant, friends-visible marks, the friends map, the overlap, and the Friends page. Follow adds a second button and a second question ("do I follow or friend?") for little in return, since what a person makes public is reachable anyway. This plan removes follow for people, keeps it for collections, and makes friendship easy to start: a friend link that works like a collection's invite link, turning into a request the opener accepts, and one place where requests wait.

Nothing here needs a notification center. The API already writes notification rows for the things that need an answer; the app never read them. This plan reads them in two places and shows a count in one.

## Decisions

### Friends only, for people

- The profile page shows one button: **Add friend**, then **Requested**, then **Friends**. Follow goes entirely for people (decided 2026-10-07): the button, the `follow` and `unfollow` operations and tools, and the `following` and `followed_by` fields on a profile. A migration deletes the person `follow` edges. Friendship implies following: the feed and Friends read friends only, which is what the feed already does once the follow list is empty.
- Following a **collection** stays as it is: a one-way subscription to a list, from its page and its menu. It is a different thing (attention to a list, not a relationship with a person) and the Collections page already has a section for it.
- Becoming friends still means both agreed: a request, then an accept. A request that crosses one from the other side is accepted at once, as today.

### A friend link

The same shape as a collection's invite link (plan 24): a link that carries an invitation to whoever opens it.

- **Make it** from your profile's share menu and from Friends: "Copy friend link". One link per person, kept until regenerated.
- **Open it** signed in, and it becomes a friend request from the link's owner to you, as if they had found your profile and asked. You then see it on Friends under **Asking to be friends**, with Accept beside it, and the owner sees it as an outgoing request. Nothing is accepted on the opener's behalf: the link binds the request to the account that opened it, and the opener answers. Signed out, you sign in or sign up first and come back, which is how a request reaches an account that did not exist when the link was sent.
- If a request already runs the other way (the opener had asked the owner), opening the link accepts it, as crossing requests do today. If they are already friends, or either blocks the other, the link does nothing. Opening your own link does nothing.
- It lands on the owner's profile, which shows the request waiting, with Accept right there too.
- It reuses the `invite_link` table: `resource_kind` `person`, the person's id, and `role` `friend`. The table is new and empty, so widening its role check is a rebuild of nothing.
- `POST /me/friend-link` makes or regenerates it; `POST /invites/{token}` opens it, as it opens a collection's. The web route `/i/{token}` serves both.

### What waits for you, and where

Three kinds of thing need an answer from a person:

| What | Who answers | Where it shows |
|---|---|---|
| A friend request | you | Friends, at the top: **Asking to be friends**, with Accept and Decline |
| A request for access to your collection | you, as admin | the collection's Share dialog, under the people: **Asked for access**, with Approve (at a role) and Decline |
| An email invite you sent that hasn't attached | nobody; it's pending | the Share dialog, among the people, as "name@… · invited" with a way to withdraw it |

And one count: **the number of requests waiting**, on **Friends in the rail** and on the Share button of a collection with open requests. It's the unread notifications whose activity is a `friend_requested` or `access_requested`, read with the session once per page load and after any answer; the rail already loads the person's collections the same way.

- Decline on a friend request is the existing unfriend call on the requester (it removes the request edge). Approve on an access request is the existing `resolveAccessRequest`.
- Answering marks the notification read. Everything else the API notifies about (a grant received, a comment, a like) stays unread and uncounted for now; those are news, not questions, and Friends and the collection's activity already tell them.
- No bell, no list of notifications, no email digests. If news ever needs a place, it is a section on Friends, not a new page. (Plan 49 adds a bell for what asks for attention only: shares with you and requests for yours. News still has no bell.)

## Data and API

- Migration: `invite_link.role` allows `friend`; `resource_kind` may be `person`; every `edge` row of kind `follow` is deleted.
- Removed: `PUT`/`DELETE /people/{handle}/follow` and the `follow` and `unfollow` tools; `following` and `followed_by` on `PersonWithRelationship`. The feed's people are the viewer's friends.
- `POST /me/friend-link` → `{ url }`; body `{ regenerate? }`. Scope `write:social`. Tool `create_friend_link`.
- `POST /invites/{token}`: when the link is a person's, writes a `friend_request` edge from the link's owner to the opener (or accepts the opener's own earlier request), unless they are friends already or either blocks the other; records `friend_requested` with the owner as actor, which notifies the opener as any request does; and answers the owner's profile with the relationship. When it's a collection's, as plan 24.
- `GET /me/notifications` is read as is; the app counts the unread ones whose verb is a question.
- `GET /me/friends` already returns `incoming` and `outgoing`.

## Steps

1. Remove following people: the button, the routes, the tools, the relationship fields, the feed's follow list, and the edges (migration). One button, three states, on the profile. Friends gets Decline beside Accept and "withdraw" on outgoing requests.
2. The friend link: migration, route, tool, the share menu entry on the profile and on Friends, and `/invites/{token}` opening it. A test: make, open as another person, a request from the owner waits and Accept makes them friends; open with a request already running the other way, friends at once; blocked or already friends, nothing; regenerate, the old one is dead.
3. The counts: Friends in the rail, and the Share button on a collection with open requests.
4. The Share dialog's two new rows: access requests with Approve and Decline, and pending email invites with withdraw.

## Not in this plan

A notification center or page, email or push for any of this, groups as a way to befriend many at once, and suggestions of people to befriend. Following a person may come back as a one-way relationship if public profiles make it useful; it would be a new edge, not the old one.

## What the build settled

- **The friend link is the profile's address** (`/@handle?friend=token`, 2026-10-07), not `/i/{token}`: it unfurls as the person, and signed out it lands on their profile with who is asking and what friends get, then sign-in comes back to it. Signed in, it makes the request and shows the clean profile with Accept waiting. `GET /invites/{token}` says what a link is for without opening it. It unfurls on the site's own share image with text naming the person, not their avatar. Links made in the `/i/{token}` form were retired by migration 0010 rather than kept working; `/i/{token}` opens only a collection's link.

- The friend link lives at `POST /me/friend-link`, not under `/people/me`, where `me` could be someone's handle.
- The counts read the open questions directly, not unread notifications: a request you have seen but not answered still waits. Friends in the rail counts friend requests received from anyone not blocked either way (`waiting.friends` on `GET /me/nav`, in the same trip as the rail's collections). The Share button counts the collection's open requests, which come with the grant list (`requests` on `GET /collections/{id}/acl`, in the same trip as the pending invites). The budget test holds for both.
- Approve grants the role asked for; the person's role can be changed in the list after, like anyone's.
- Withdrawing an email invite is `DELETE /collections/{id}/invites/{invite_id}`.
- The person-follow activity rows already written stay in history; the feed no longer reads follows, and Friends doesn't tell them.

