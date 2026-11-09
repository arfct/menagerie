# The bell: what asks for your attention

_Plan 49. 2026-10-18. Built 2026-10-18. Reverses plan 26's "no bell, no list of notifications" for one narrow list. Siblings: [05](05-brand-and-positioning.md) (no urgency), [07](07-implementation.md) (notification rows, decision 7), [26](26-friends-and-notifications.md) (friends and notifications), [48](48-friends-as-a-group.md) (friends as a group)._

## Why

Menagerie already wrote a notification for each share, request, comment, and like, but showed none of them. A collection shared with you, or a request to see one of yours, had nowhere to wait except an email.

## What the bell holds

Only what asks for your attention:

- **A collection shared with you:** shared directly, by an emailed invite to an address you hold, or by approving your request.
- **A collection handed to you:** someone made you its owner. You already held it, but it is now yours to answer for. _Added 2026-11-08: the transfer route had always written this notice and the bell had words for it, but `NEEDS_ATTENTION` left it out._
- **A request for one of yours:** someone asking to see or edit it. The line opens the collection's Share dialog, where you answer. Answering, there or anywhere, marks the notice read.

Not in the bell, because they're news, not questions:

- Comments, replies, and likes, which the collection tells.
- Friend adds, which Sharing already counts with Add back.
- Accepted invites.
- Friends' activity, which stays under Shared with you on Sharing.

## How it looks

- A bell sits just above the account at the foot of the rail. On a phone, it sits beside the avatar in the band.
- Something unread shows as a dot, not a count, and nothing about it is urgent (plan 05).
- Opening it lists the notices, newest first, and marks them read.

## How it works

- `NEEDS_ATTENTION` in `worker/src/social/notify.ts` is the one definition: a `granted` or `transferred` activity naming the recipient, or a `requested_access` activity.
- `GET /me/notifications?attention=true` lists those. `GET /me/nav` counts the unread ones as `waiting.inbox`, in the same trip as the rail's collections, so the request budget holds.
- A share with one person who didn't hold the collection now writes a notification, beside the email it already sent. A role change writes neither.
