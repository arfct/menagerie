# Invite sign-in: recorded in plan 44, no code change

_Draft for [plan 62](../62-review-and-next-steps.md), phase 1, item 1.2. Not an issue: plan 62 decision 3 keeps the rule as built, and the risk is written into [plan 44](../44-email-invites.md), "The risk taken", in the same change as plan 62._

## What was found

`POST /auth/invite/:token` signs whoever holds an emailed invite in as the invited address, including an address that already has an account, and sets a session (`worker/src/auth/routes.ts:134-146`; IR:148). An invite lives 14 days (`worker/src/sharing/emailInvites.ts:18`). Read from code; not exercised against production (IR:217).

## Decision

Kept. The common case is one person with two addresses, and plan 44 chose one click for it.
