# Emailed invites: a link of their own, accepted with any account

_Plan 44. 2026-10-17. Built. Siblings: [03](03-social-fabric.md) (identity and pending grants), [24](24-pages-and-people.md) (invite links), [26](26-friends-and-notifications.md) (who sees what changed). Issue #131 generalizes the placeholder to groups and friend requests; this plan is the collection case._

## Summary

An invite by email used to link to the collection and ask the invitee to "sign in with this address." Anyone who signed in another way, such as a personal Gmail for a work address, never received the grant: it waited on an address their account did not have. Now each emailed invite carries its own link, `/i/<token>`. The token reaches only the invited inbox, so opening it proves the address the way a magic link does. Accepting grants the collection and adds the invited address to the account that accepts, so later sign-ins with that address land in the same place.

## The link

- **One token per invite**, 128 bits, stored as its SHA-256 on `pending_grant` (`token_hash`), as login tokens are. It works once and for 14 days (`expires_at`); withdrawing the invite deletes it.
- **The same path as invite links**, `/i/<token>`. `GET /invites/{token}` looks up an invite link first, then an emailed invite, and answers `kind: email` with the collection, who sent it, the role, and the address with its name shortened (`j…@example.com`), since a forwarded email can put the page in front of someone else.
- **Opening changes nothing.** Mail scanners follow links; the page waits for a click either way. Signed in, the button is "Accept as @handle." Signed out, it is "Continue as j…@example.com" or "Sign in another way," which comes back to the page.

## Accepting

- **Signed in** (`POST /invites/{token}`): the grant, in the inviter's name, at the invite's role, never lowering one the person holds; the invited address added to the account as an `email` identity; the inviter notified; other open invites to that address claimed too. `claimed_by` records who accepted.
- **Continue as the address** (`POST /auth/invite/{token}`): signs in as the address (the person who has it, or a new one, per plan 03's matching), accepts, sets the session cookie, and redirects to the collection. The page then loads whole, because the viewer changed.
- **Another account has the address**: the invite is theirs to accept. The answer is 409 and nothing changes. This is rare, because an invite to a known address becomes a grant at once, and an address joining an account claims its invites.
- **Apple relay addresses** are never added to an account, as they are never matched at sign-in (plan 03).

## The risk taken

A forwarded invite can be accepted by whoever receives it, and accepting adds the invited address to their account. The owner chose this over an invite that only grants the collection, because the common case is one person with two addresses. The page names the address before the click, the inviter sees who accepted, and the link works once.

## What the build settled

- **Migration 0015** adds `token_hash`, `expires_at`, and `claimed_by`, with a unique index on the hash. Invites made before it have no token and are claimed, as before, by signing in with the address.
- **Tests** in `worker/tests/social.test.ts` cover the stored hash and expiry, peeking without spending, accepting with another account (the address joins it, once), continuing as the address, an expired invite, and an address another account has.

## Reopens when

- Someone reports an invite accepted by the wrong person: then the address joins an account only after a second confirmation sent to it.
- Groups and friend requests take email placeholders (#131): the same token and page serve them.
