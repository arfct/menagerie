# Emailed invites: a link of their own, accepted with any account

_Plan 44. 2026-10-17. Built. Siblings: [03](03-social-fabric.md) (identity and pending grants), [24](24-pages-and-people.md) (invite links), [26](26-friends-and-notifications.md) (friends and who sees what changed). Issue #131 generalizes the placeholder to groups; this plan is the collection and friend cases. Friend invites by email no longer send anything: since [48](48-friends-as-a-group.md), adding an address no account has waits until it connects, and email is only for collection invites._

## Summary

An invite by email used to link to the collection and ask the invitee to "sign in with this address." Anyone who signed in another way, such as a personal Gmail for a work address, never received the grant: it waited on an address their account did not have. Now each emailed invite, to a collection or to be friends, carries its own link, `/i/<token>`. The token reaches only the invited inbox, so opening it proves the address the way a magic link does. Accepting grants the collection or makes the two friends, and adds the invited address to the account that accepts, so later sign-ins with that address land in the same place. An address already on an account, the first one or one added later, needs no invite: a collection invite becomes a grant and a friend invite a friend request, at once.

## Addresses are seen only by whoever typed them

- **Pending invites** show the address to the person who sent the invite and to no one else. Another admin of the collection sees "Invited by Ada" (`email: null`, `invited_by`). A friend invite is listed only to its sender.
- **The invite page never names the address**, not even shortened: a forwarded email can put it in front of someone else. It says who invites to what, and "Continue with the invited address."
- **The emails a person's account carries** are listed only to them, in Settings, from a signed-in browser; an agent's token cannot read them.

## The link

- **One token per invite**, 128 bits, stored as its SHA-256 (`token_hash`), as login tokens are. It works once and for 14 days (`expires_at`); withdrawing the invite deletes it.
- **The same path as invite links**, `/i/<token>`. `GET /invites/{token}` looks up an invite link first, then an emailed invite, and answers `kind: email` with `invite: collection` (the collection and role) or `invite: friend`, and who sent it.
- **Opening changes nothing.** Mail scanners follow links; the page waits for a click either way. Signed in, the button is "Accept as @handle." Signed out, it is "Continue with the invited address" or "Sign in another way," which comes back to the page.

## Accepting

- **Signed in** (`POST /invites/{token}`): the collection, granted in the inviter's name at the invite's role and never lowering one the person holds; or the friendship, made at once because the click is the yes. The invited address joins the account as an `email` identity, the inviter is notified, and other open invites to that address are claimed too. `claimed_by` records who accepted.
- **Continue with the address** (`POST /auth/invite/{token}`): signs in as the address (the person who has it, or a new one, per plan 03's matching), accepts, sets the session cookie, and redirects to the collection or to Sharing. The page then loads whole, because the viewer changed. A new account claims the address's invites as it is made, which leaves a friend invite as a request; the accept that follows answers it.
- **Another account has the address**: the invite is theirs to accept. The answer is 409 and nothing changes. This is rare, because an invite to a known address never waits, and an address joining an account claims its invites.
- **Signing up with an invited address** claims its invites: collection invites become grants, friend invites become friend requests to answer.
- **Apple relay addresses** are never added to an account, as they are never matched at sign-in (plan 03).

## Removing an address

Settings lists each address on the account and how it signs in. One that only email sign-in uses, such as one an accepted invite added, can be removed (`DELETE /me/emails/{email}`): it stops signing in, and invites to it no longer reach the account. One that a Google or Apple sign-in carries goes only with that sign-in, and the last way to sign in stays.

## The risk taken

A forwarded invite can be accepted by whoever receives it, and accepting adds the invited address to their account. The owner chose this over an invite that only grants, because the common case is one person with two addresses. The inviter sees who accepted, the link works once, and the person can remove the address in Settings. Stated plainly ([62](62-review-and-next-steps.md), decision 3, kept as built): for its 14 days an emailed invite is a sign-in link to the invited address, including an address that already has an account, and the person who sends it is someone else. Whoever holds a forwarded, logged, or previewed copy of the email can open that account.

Asking by a known address tells the sender which account has it: the friend request appears under their asks, as a collection invite to a known address shows the grant. That is the request working as asked; the address itself is still shown to no one else.

## What the build settled

- **Migration 0015** adds `token_hash`, `expires_at`, and `claimed_by` to `pending_grant`, with a unique index on the hash, and the `friend_invite` table. Invites made before it have no token and are claimed, as before, by signing in with the address.
- **API**: `POST`, `GET /me/friend-invites` and `DELETE /me/friend-invites/{id}` (an MCP tool, `invite_friend`, for the first); `GET /me/emails` and `DELETE /me/emails/{email}`, session only.
- **Pages**: the invite page's two kinds; Sharing's "Ask someone by email" with the open invites and Withdraw; Settings' email addresses; the share dialog's pending rows.
- **Tests** in `worker/tests/social.test.ts` cover the stored hash and expiry, peeking without spending or naming the address, accepting with another account, continuing as the address for both kinds, an expired invite, an address another account has, a known address (first or added) as a friend request, signing up with an invited address, withdrawing, another admin's view of pending invites, and listing and removing addresses.

## Share emails and unsubscribe (2026-10-17)

- **Every share with one person is emailed** as well as told in the app: by handle, by an address already on their account, or by approving their request ("Ada let you into …"). Only when they newly gain access; a role change isn't news. Sharing with Friends, a group, a link, or everyone emails no one, so one share never mails dozens. Adding someone to Friends is never emailed (plan 48).
- **Unsubscribe** (migration 0017): every invite and share email carries a footer link to `/unsubscribe/<token>` and the one-click headers (`List-Unsubscribe`, `List-Unsubscribe-Post`, RFC 8058) that mail apps show as Unsubscribe. The token is a signed hash of the address, so neither the link nor the `email_suppression` table holds the address. Opening the page changes nothing (a scanner can't unsubscribe anyone); its button, or a mail app's one click, does. Settings has the same switch, "Email me when someone shares a collection with me", over every address on the account. An unsubscribed address's invites still wait and resolve if it signs up. Sign-in links, which a person asks for, are sent regardless.

## The Share dialog's field (2026-12-26)

The add line at the top of the Share dialog takes a handle or an email address, as plan 09 described it. An @ further in than the first character makes it an address. An address on an account gets the role at once and appears among the people; any other is emailed an invite and appears as "invited", with withdraw. Someone the viewer already has an open invite to is not emailed again: the dialog says so. What was typed stays in the field when the write fails.

The web's Contact Picker API is not used. By MDN's compatibility data on 2026-12-26 it ships only in Chromium browsers on Android; Safari on iOS has it behind a flag, and no desktop browser has it.

## Reopens when

- Someone reports an invite accepted by the wrong person: then the address joins an account only after a second confirmation sent to it.
- Groups take email placeholders (#131): the same token and page serve them.
