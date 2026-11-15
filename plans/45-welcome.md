# Welcome: where a new account and an accepted invite land

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): the checked box adds the inviter to your Friends at once; there is no request for them to answer ([48](48-friends-as-a-group.md))._

_Plan 45. 2026-10-17. Built. Siblings: [44](44-email-invites.md) (emailed invites), [26](26-friends-and-notifications.md) (friends), [03](03-social-fabric.md) (identity). Settles #125 (a new person's handle) and touches #127 (a sentence at first steps)._

## Summary

Accepting an emailed invite used to drop the person straight into the collection, with no word about who invited them, what their handle is, or the address the invite just added to their account. Now it lands on `/welcome` first, and Continue goes on to what the invite opened. Friendship is how most of the site's content is seen, so the page offers it, from the new person, without making it for them.

## When it shows

- **A new account's first sign-in**, by Google, Apple, or an email link, lands here, then goes on to where it was headed (`firstLanding` in `worker/src/auth/routes.ts`). Mid-flow it does not: an agent's or an app's OAuth consent (`/oauth/…`), the share sheet (`/share`), the extension's panel (`/panel`), a quick add (`/add`), and an invite page (`/i/…`) go straight on, because the person came to finish something else.
- **"Continue with the invited address"** (a new or existing account, signed in by the invite's token) always lands here: `/welcome?next=/c/<id>`, or `next=/friends` for a friend invite.
- **Accepting while signed in** lands here only when the invited address was added to the account; otherwise it goes straight to the collection, as before.
- `next` is a path on the site or home; a welcome page never leads elsewhere.

## What it holds

- **"welcome" in the band**, as other pages show their name, and a line: "You're in, Name."
- **Your handle**, prefilled and editable on the spot, with where collections live and that old handles keep redirecting.
- **Who invited you**, read from the invites the person took up in the last week (`GET /me/invited-by`), never from the link, so a crafted URL cannot put a stranger here. Each inviter not already a friend has a checked box, "Add Name as a friend" (or "Accept Name's friend request" when they asked first). Continue sends the checked ones a friend request. Friends and requests already made are said in a line instead.
- **Your email addresses**, with Remove on any an invite added (plan 44's rules), and that only you see them.
- **Continue**, the one step on.

## Friendship: offered, not made

A collection invite is consent to share one list, not to be friends. Friends see each other's marks by default, everything shared with friends, and each other's activity. So:

- **A collection invite never makes a friendship.** The welcome page's checked box sends the inviter a request, from the new person; the inviter answers it. That keeps the way in to one click for the newcomer and leaves the inviter's friends-only content behind their own yes.
- **A friend invite is the inviter's yes.** Accepting it, by either button, makes the two friends at once; the welcome page then says so instead of asking.
- **Blocked people never appear**, and neither do people already friends or already asked.

The box is checked because the person who invited you is the likeliest friend you have here, and a request costs nothing until answered.

## What the build settled

- `GET /me/invited-by` (read scope): the senders of invites the person accepted or claimed by signing up in the last seven days, newest first, with `relationship` and `via` (`collection` or `friend`).
- `/c/<id>` reached by client navigation dropped the server function's query into the readable address (`?payload=…`); the redirect now keeps a query only when the request was the page itself.
- Tests: `worker/tests/social.test.ts` covers who invited you and that no one else appears, and the welcome redirect from "continue". Checked by hand in the local app: continuing as a new address, the checked box sending a request, Continue to a clean collection address, and changing the handle.

## Added 2026-10-17

- **A friend link brings a new person through welcome**: "Ada sent you their friend link", with a checked **Add Ada to your Friends**; Continue goes on to Ada's profile, which says that once Ada adds them back they'll see what she shares with friends.
- **Shared with you**: the collections already shared with the person, and the people who share with them, as links, so a new person has somewhere to go.

## Reopens when

- A first sign-in mid-flow should still see it once: then it shows on the person's next visit instead.
- Inviters say requests from everyone they shared a list with are noise: then the box starts unchecked for collection invites with many recipients.
