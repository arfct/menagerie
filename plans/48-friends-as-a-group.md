# Friends as a group: adding someone is your own act

_Plan 48. 2026-10-17. Built 2026-10-17. Replaces plan 26's mutual friendship and plan 47's request-based proposals, keeping 47's decided pieces. Siblings: [03](03-social-fabric.md) (edges, groups, grants), [05](05-brand-and-positioning.md) (refusals), [25](25-marks.md) (marks), [26](26-friends-and-notifications.md) (friends only, the friend link), [44](44-email-invites.md) (emailed invites), [45](45-welcome.md) (welcome), [47](47-easy-friends.md) (easy friends), issue #130 (groups as share targets)._

## Summary

Today two people become friends when one asks and the other accepts, and nothing is shared until both have. Each step waits on someone. This plan makes it one person's act: everyone has a group called **Friends**, and adding someone to yours lets them see what you share with friends, at once, with nothing for them to accept. They see in the app that you added them, with **Add back** beside it, and when both have added each other they are friends in the old sense. No one ever sees anything without its owner having added them, so there is nothing to approve and no request to wait on.

Your feed shows the people you added: what they let you see. Being added by someone puts nothing in your feed until you add them back, so adding is never a way to push into someone's attention.

Following, a separate subscription to someone's feed, is deferred. Adding someone already says "show me their things," and no one needs to ask for access when the person who has it can give it. Following returns when public profiles do, or when a person wants someone's feed without sharing their own.

The change is smaller than it sounds. Friendship is already stored as two one-way rows, and access already reads only the owner's: "Ada's friends can see this" is the row from Ada to the viewer. Adding someone writes that row alone.

## The model

- **Friends** is a group every person has. It's the only group most people will ever see. Adding a person: from their profile (**Add to Friends**), by handle, by email address, from the welcome page, or from someone who added you (**Add back**).
- **Adding is immediate and one-way.** The person you add sees what you share with friends: collections shared with Friends, and your marks unless you keep them to yourself (plan 25). It shares nothing of theirs with you.
- **They're told in the app**, "Ada added you to Friends", with **Add back**, one tap. Nothing is emailed: adding someone is never a message (decided 2026-10-17).
- **Friends means both.** Two people who have each added the other are friends; the app says so. One-way is shown as plain facts: "Ada shares with you", "You share with Ada". Nobody is ever shown which group they're in, or that a group exists beyond Friends.
- **Removing is quiet.** Remove someone from Friends and they stop seeing what you share with friends; they aren't told. Block stays as it is: it removes both directions and hides each from the other everywhere.
- **Your feed** is the activity of the people in your Friends that you're allowed to see. Someone who added you, but whom you haven't added, appears under **Shares with you** on Sharing, where their things can be browsed and added back, not in the feed.

## What changes where

| Today (plans 26, 44, 45, 47) | With groups |
|---|---|
| Add friend sends a request; the other accepts | Add to Friends shares at once; they get "added you" with Add back |
| Friend link opens as a request from its owner to you | The link opens its owner's profile with **Add to Friends** (your act, sharing yours with them) and tells them you did, with Add back. Opening alone does nothing, and the link never shares its owner's things with whoever has it |
| Ask by email, known address: a request | Add by email: added at once, told in the app |
| Ask by email, new address: an emailed invite; accepting makes friends | The address waits in your Friends, and nothing is sent; when it joins or is added to an account, it becomes the add, and the welcome page offers **Add Ada to your Friends** |
| Welcome page: a checked box sends the inviter a request | The checked box adds the inviter to your Friends, at once |
| Friend requests waiting, with a count on Sharing | Nothing waits. "Added you" items show on Sharing, with Add back, and count until seen |
| A plan 47 request email with Accept | No email: the app tells them |

## Kept from plan 47

- The friend link as a **QR code** and through the system **share sheet**.
- No growth email: email is only for inviting someone to see things (a collection), never for adding a friend.
- **"New collections are seen by"**, Only you or Friends, in Settings, the create sheet, and the welcome page, starting at Only you.
- **People you already share a collection with**, offered on Sharing with Add to Friends.
- No growth loop: no rewards, no strangers suggested, no contacts unless asked, no reminders.

## Groups beyond Friends

Groups are already in the data (`person_group`, `group_member`) and can already be a collection's share target. This plan doesn't add a way to make more of them; #130 does, later, on the same rules: one person's act, never shown to members, and a collection or marks can be shared with any group. When it lands, Friends becomes that table's first group, with the friend rows moved into it.

## Data and API

- **No new tables.** An `edge` of kind `friend` from A to B means A added B to A's Friends; `areFriends(owner, viewer)` already reads exactly that. Mutual is both rows.
- `PUT /people/{handle}/friend` adds (one row, immediate) and records `friend_added` with the person as target, which notifies them; `DELETE` removes your row only, quietly. The crossing-request logic and the `friend_request` edge go.
- **Migration:** every `friend_request` edge from A to B becomes a `friend` edge from A to B (A asked to be friends, so A meant to share), and B is notified as if added now. Mutual friends keep both rows, unchanged. Open `friend_invite` rows stay; claiming one adds the invitee to the inviter's Friends instead of making a request.
- `relationship` on a person: `you_share` (your row to them), `shares_with_you` (theirs to you), `friends` (both), `blocked`. `friend_requested` and `friend_request_received` go.
- `GET /me/friends` returns `friends` (you added them; mutual flagged) and `shares_with_you` (they added you, you haven't), replacing `incoming` and `outgoing`.
- **Feed** (`worker/src/feed/routes.ts`): the people you added, and of their activity only what their rows to you allow. Today's query reads your rows; it adds the check of theirs.
- **Marks** (`worker/src/marks/store.ts`): whose marks a person may see (the friends map, "friends who marked this") read the person's own rows, which mutual friendship made the same as theirs; it now reads the rows of people who added them.
- `POST /me/friend-invites` becomes "add by email"; `invite_friend` keeps its name for agents, with the new meaning in its description.
- The welcome page's `GET /me/invited-by` stays; its box's action becomes adding the inviter.
- Sharing's count becomes unseen "added you" notifications, not requests.

## Steps

1. **One-way adding** with the "added you" notification, Add back, quiet remove, relationship fields, and the migration of open requests. About a day and a half.
2. **The feed** reads both rows. About half a day.
3. **Sharing:** your Friends (mutual marked), Shares with you, and people you already share a collection with. About a day.
4. **Add by email:** a known address adds at once; any other waits, with nothing sent, until it connects. About half a day.
5. **The friend link, QR, and share sheet** on the new meaning; welcome's box adds. About a day.
6. **"New collections are seen by"** in Settings, the create sheet, and the welcome page. About a day; one column.

Following and groups beyond Friends are later plans.

## What the build settled

- **Migration 0016** turns every open request into the add its sender asked for, and adds three person columns: `sharing_seen_at` (Sharing's count of new adds), `default_visibility` (`private` or `friends`), and `friend_emails`. No table is added; the `friend_request` edge kind is no longer written.
- **Operations renamed** to say what they do: `addFriend` (`add_friend` for agents) and `removeFriend` (`remove_friend`), on the same `/people/{handle}/friend` path. New: `POST /me/friends/seen` and `GET /me/known`.
- **Accepting an emailed friend invite is mutual**: the invite was the sender's add, and the click is the invitee's add back. Signing up with an invited address, without that click, only puts the invitee in the sender's Friends; the welcome page's box adds back.
- **No email for adding** (decided 2026-10-17, after first shipping one): being added is told in the app only. Adding an address no account has waits, with nothing sent and no expiry, and becomes an add when the address joins or is added to an account. Email stays for invites to see a collection. The `friend_emails` column from migration 0016 is unused.
- **The feed never tells a one-way add**, only `befriended`, so no one learns who is in whose Friends. Its marks need the other person's row as well as yours.
- **Whose marks you see** (friends map, "friends who marked this", overlap) now reads the rows of people who added you; under mutual friendship it read your own, which was the same thing.
- **The QR code** is drawn from `qrcode-generator`'s module grid in the page's own ink, on Sharing under Add by email. The friend link goes out through the system share sheet on a touch device and is copied elsewhere.
- **Tests** in `worker/tests/social.test.ts` cover one-way adding, the count and its clearing, the first-time notice and email, adding back to friends, quiet removal, the feed and overlap reading both rows, the friend link changing nothing, add by email, people you already share with, and the default visibility.

- **Adding an address not yet on Menagerie offers "Send them your friend link"**, from the person's own mail app, or the share sheet on a phone, so they can reach someone without Menagerie emailing anyone.

## Steelman: keep friendship mutual

Mutual friendship is one fact, symmetric and easy to read: we're friends or we aren't. One-way adds states (I share with you, you share with me, both), and some people will feel the asymmetry ("she added me but I didn't add her"). Google+ Circles is the cautionary tale: most people never managed their circles. The plan keeps one visible group, never shows anyone which group they're in, and says the states as plain facts. In return it removes every wait, which is the friction this work set out to remove.

## Calibration

Certain: `areFriends` reads only the owner's row (`worker/src/access/roleFor.ts`), marks read the owner's rows, and the feed reads the viewer's; groups and group grants exist in the schema. Uncertain: how often people add someone who never adds back, and whether one-way feels unkind. Unknown: whether Shares with you, outside the feed, is enough for someone to notice they've been added; the email answers most of that.

## Reopens when

- Public profiles enter scope (plan 05): following, for public things, returns.
- People want someone's feed without sharing theirs: following returns as feed-only.
- One-way adds go unanswered for long enough that people ask what they mean: show "Ada added you" more prominently, never automatically add back.
