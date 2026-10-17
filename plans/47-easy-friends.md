# Easy friends: one tap each way, and something to see after

_Plan 47. 2026-10-17. Decided 2026-10-17: friend links keep the request, a setting chooses the default for new collections, and requests go out by email once. Siblings: [03](03-social-fabric.md) (edges, blocks, the friends grant), [05](05-brand-and-positioning.md) (refusals: growth loops, engagement optimization, public discovery), [24](24-pages-and-people.md) (Friends and invite links), [25](25-marks.md) (friends-visible marks), [26](26-friends-and-notifications.md) (friends only, the friend link, what waits), [44](44-email-invites.md) (emailed invites), [45](45-welcome.md) (the welcome page)._

## Summary

Friendship is how most of Menagerie is seen: friends see each other's marks, collections shared with friends, and each other's activity. So it has to be easy to make and worth having the moment it's made. Today it is neither, quite. A friend link needs the opener to land, find a request, and accept it. A request by handle waits until the other person happens to open Sharing. And once two people are friends, they often see nothing, because a new collection starts private. This plan keeps the one relationship plans 03 and 26 settled, mutual and both-agreed, but makes each person's agreement a single tap, lets requests reach people where they are, and makes a new friendship show something on day one. It adds no growth loop: nothing rewards inviting, nothing suggests strangers, and nothing goes out that a person didn't send.

## Where it catches today

| Path | Steps for the person joining | What catches |
|---|---|---|
| Friend link, signed in | Open, see the profile, go to Sharing, Accept | The link already is the sender's yes; the opener still answers a request |
| Friend link, signed out | Open, sign up, come back, go to Sharing, Accept | The same, after sign-up |
| Ask by handle | (the asker: find the profile, Add friend) Then the other person notices the count, opens Sharing, Accepts | Nothing reaches a person who isn't in the app |
| Ask by email, new address (plan 44) | Open the email, one click | Already one tap |
| Ask by email, known address | As ask by handle | The email address was known, but no email goes out |
| Collection invite, then friendship (plan 45) | Welcome's checked box sends a request; the inviter accepts in the app | The inviter's answer waits on the app |
| In the same room | Each searches the other's handle | No way to hand a link across a table |
| After friends | Open their profile | Their collections start private, so there may be nothing |

## Principles

1. **Both agree, one tap each.** Friendship stays mutual. A request a person sends is their yes; the other person's single tap, where the request reaches them, is theirs.
2. **A request reaches people where they are**, not only inside the app: by the email the asker typed, or the address on the account, once, with its own link.
3. **Nothing becomes visible without its owner's yes.** Making friends never widens what someone shares; defaults are said where they apply.
4. **No growth loop** (plan 05): no rewards, no suggestions of strangers, no contact import unless asked, no reminders about unanswered requests.
5. **Easy to undo, quietly.** Unfriend and remove are one step and tell no one.

## Proposals

### 1. Friend links keep the request, answered where they land

Decided: opening a friend link still makes a request from the sender that the opener answers. A link travels, and the request is the pause that keeps a forwarded link from making friends nobody meant. The answer moves to where the opener already is:

- Landing on `/@handle?friend=token`, signed in: "Ada wants to be friends" with **Accept** and **Not now** right there, so it's one tap, not a trip to Sharing. Signed out: sign up or in, and come back to the same page with the same two buttons.
- **Who came through the link** shows on the sender's Sharing page, newest first, each with Remove, so a link that travelled further than meant is easy to tidy. Regenerating the link stops it working, as today.
- The link doesn't expire: it's a standing "add me" for a bio or a message, and it can be regenerated.

### 2. Across a table

- The friend link as a **QR code** on Sharing, on the profile's share menu, and in the iOS app. Scanned, it's proposal 1.
- **Share friend link** uses the system share sheet on phones (Messages, WhatsApp, Mail), with the link's unfurl naming the person. Copy stays for desktop.

### 3. Requests that travel

- A **friend request by handle, or to a known email address,** also sends the other person one email from `hello@menagerie.fyi`: "Ada wants to be friends", with its own link. The link is single-use and good for 14 days, and lands on a page with **Be friends** and **Not now**, like plan 44's invites. It goes to the address on their account, so the asker never learns it.
- One email per request, never a reminder. A person can turn request emails off in Settings, and a request from someone they've declined or blocked sends nothing.
- The welcome page's request to an inviter (plan 45) travels the same way, so the inviter's yes is one tap from their inbox.

### 4. Answer where you are

- Accept and Not now wherever a request shows: the rail's count opens a small list with both buttons; the profile of the person asking; the feed, as its first item while requests wait.
- Not now is quiet: the request goes, and the asker sees nothing change. They can't ask again for 30 days; until then, the person declined can still ask them.

### 5. Something to see on day one

Decided: a setting, not a new default.

- **"New collections are seen by"**, Only you or Friends, in Settings beside who sees your marks. It starts at Only you, as today, so nobody's lists become visible without their choosing. The create sheet starts from it and says it ("Friends can see this" or "Only you"), with the picker beside it.
- **The welcome page offers it** (plan 45), as one line under the handle, since that's when someone is deciding what this place is for. Choosing Friends there is the frictionless path; skipping it keeps Only you.
- A person's existing collections don't change when the setting does. Saved stays private either way.
- On becoming friends, both land on, or are offered, the other's profile: the collections they share with friends, and the marks they show.

### 6. People you already know, from what you share

Not suggestions in the growth sense: only people already in a collection with you (a grant, either way), shown on Sharing as "You share Tokyo ramen with Bo", with **Be friends**. No friends of friends, no contacts, no counts. A person who declined, or is blocked, never appears.

## Kept as they are

One relationship, mutual and both-agreed (plan 26). No following people. Blocks hide each from the other everywhere. Marks stay friends-visible by default (plan 25). Groups as share targets wait for #130.

## Steelman: friction protects people

Two taps and a waiting request are a pause, and a pause is where someone notices they're about to let a near-stranger see their places and lists. A one-tap link in a group chat of forty could make forty friends by lunch, each seeing everything shared with friends. That's why the friend link keeps its request (decided), why new collections stay private unless a person chooses otherwise, and why Not now is quiet.

## Data and API sketch

- `POST /invites/{token}` on a person's friend link: writes the request as today, and records who came through the link (`invite_link_use`: link, person, at). `GET /me/friend-link/uses` and `DELETE` one, which withdraws the request or unfriends, quietly.
- A friend request writes a `friend_request_link` row (token hash, 14 days) and mails it; `/i/<token>` gains kind `friend_request`; `POST` accepts, `DELETE` declines. Settings gains `friend_request_email` (on by default).
- `relationship` gains `declined_until`, so a second request inside 30 days answers as if sent and does nothing.
- `person.default_visibility` (`private` or `friends`, default `private`) on `PATCH /me`; `POST /collections` without `visibility` uses it. The create sheet and the welcome page read and write it.
- `GET /me/known`: people with a grant either way on a collection you can see, not friends, not declined, not blocked.

## Steps

1. Accept where the friend link lands, with who came through it (proposal 1). About a day.
2. QR and the system share sheet (proposal 2). About half a day; the iOS app's share sheet in its own release.
3. Request emails, with Settings and the 30-day quiet decline (proposals 3 and 4). About two days.
4. Accept everywhere (proposal 4). About a day.
5. The default-visibility setting, in Settings, the create sheet, and the welcome page, and the day-one profile (proposal 5). About a day; one migration.
6. People you already share with (proposal 6). About half a day.

## Calibration

Certain: the friend link, the email invite, and the welcome page work today (plans 26, 44, 45), and new collections default to `private` (`spec/openapi.yaml`). Uncertain: whether people expect a new collection to be private, and how far friend links travel in practice. Unknown: how many requests go unanswered today; the activity log can say, and should before step 3.

## Reopens when

- People ask for one-tap friend links: the request was the pause; the who-came-through list and Remove would carry the safety instead.
- Most people choose Friends on the welcome page: then it may become the starting value.
- Groups (#130) land: a group becomes a share target, and maybe a way to befriend a few people at once.
