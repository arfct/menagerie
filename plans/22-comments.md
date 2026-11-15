# Comments: marginalia on items, replies, and likes

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): plan 61, named below as proposed, is built; who is told about a comment is now [49](49-the-bell.md)'s._

_Plan 22. 2026-10-06. Decided and built the same day. Siblings: [03](03-social-fabric.md) (the comment role, tombstones, rate limits), [09](09-interface.md) (the margin voice), [20](20-tags-and-type-display.md) (tags on items), [21](21-marbles-as-currency.md) (gifts carry a note)._

_Amended by plan [61](61-hearts.md), proposed: likes on comments move from `reaction` rows to `like` rows; the heart is the default reaction and other emoji come back through `/hearts`._

## Summary

Comments exist today only as plumbing: an API call writes them, a role allows them, deletion tombstones them, and nothing reads them back. This plan makes them a visible part of a collection. A comment anchors on an item in a collection, so a place in a list can carry a remark about that place in that list. Comments can also sit on the collection itself. Replies make threads, and likes work on comments and on items. All of it reads in the handwritten margin voice the interface already uses for notes.

del.icio.us's founder said leaving out comments was his biggest mistake, and estimated the site could have been ten to twenty times more active with them. Menagerie's lists are made to be talked about.

## Where a comment lives

**On an item, in a collection.** The anchor is the membership row, not the thing. "Go before six" belongs to The Counter in "Seattle, worth the wait", not to The Counter everywhere. The same place in another collection starts clean. This matches notes, which already live on the item in the collection.

**On the collection.** A thread about the list as a whole: what it's for, what's missing. It shows under the description.

**Not on a thing on its own.** The entity page shows which collections hold the thing. Comments stay with the collection that gave them context. The API's option to comment on a bare entity goes away.

## What a comment is

- **Body:** plain text, up to 2,000 characters. Line breaks kept. No markup, no mentions in the first version.
- **Author:** a person, or a person's agent, labeled with the agent's name the way items added by agents are.
- **Replies:** one level. A reply names the comment it answers. Deeper nesting flattens to the same thread, in order.
- **Likes:** a count on a comment and on an item. One per person. No dislikes, no emoji picker. The existing reactions call becomes the like, with one fixed reaction.
- **Edits:** the author can edit for fifteen minutes, then the comment is fixed. An edited comment says so.
- **Deletion:** the author deletes their own. A collection's admin deletes any comment on it. A deleted comment with replies becomes a tombstone that holds the thread open. Account deletion tombstones the person's comments, as plan 03 already says.

## Who can comment

The `comment` role sits between view and edit, so an owner can let people talk without letting them edit. Anyone with a role of comment or above comments, replies, and likes. Viewers see threads and counts. Signed-out visitors to a public collection see comments but can't write.

Agents comment through the existing API call and the matching tool, under the write:social scope. A comment from an agent carries its client's name.

## How it reads

Comments pick up the margin voice: the serif italic the interface uses for a person's note on an item, set smaller, with the author's handle and the time in the type label above. On a card, a comment count sits in the type line next to the status. On a list row, the latest comment can show as a second margin line.

- **The item dialog** shows the thread under the note. A field at the bottom, in the same voice, takes a new comment. Replies indent one step.
- **The collection page** shows the collection's thread under the description, folded to its count until opened, the way activity opens.
- **Likes** are a small heart with a count, on items in the dialog and on each comment. Pressed means yours.

Nothing nags. No red badges. New comments on your collections show in Following and in notifications, which already exist for activity.

## Data

Comments are relation rows, as plan 02 set out. Each row has:

- `kind`: `comment`
- `from_id`: the membership row for an item comment, or the collection for a collection comment
- `to_id`: the comment it replies to, or null
- `author_id`, `via_client_id`, `created_at`, `updated_at`
- `attrs`: `{ body, edited_at?, deleted_at? }`

Likes are `reaction` rows with one fixed emoji, from the comment or item to the person. The item serializer already counts reactions per item in one statement. Comments add two statements per collection page: the comments for the page's items and the collection, and their like counts. That keeps the collection page within its budget from plan 17.

## API

- `GET /collections/{id}/comments` returns the collection's thread and every item thread, newest first, with like counts and the viewer's likes.
- `POST /comments` stays, with `item_id` or `collection_id` and an optional `reply_to`. The bare `entity_id` option goes.
- `PATCH /comments/{id}` edits within the window.
- `DELETE /comments/{id}` stays.
- `PUT /comments/{id}/like` and `DELETE` for the like. The same pair on items replaces the free-form reaction.
- Item and collection summaries carry `comment_count` and `likes`.

Every route runs through the one access function, and every write records activity, so comments show in Following and in notifications for the collection's owner and the thread's participants.

## Steps

1. The read path: the comments endpoint, counts on summaries, and the budget test's ceilings.
2. The writes: reply, edit, like, and the activity and notification rows.
3. The item dialog: thread, field, likes, in the margin voice.
4. The collection page: the collection's thread under the description.
5. Counts on cards and rows, and comments in Following.

## What the build settled

- **Threads read in order of writing**, oldest first, the way a conversation does; the plan had said newest first.
- **A reply to a reply** is accepted and joins the thread one level deep, recording which comment it answered. The API no longer refuses it.
- **Likes are reactions** with one fixed value, stored like any reaction, on items and on comments. The star is the like's mark, since the interface's icon set has one.
- **Counts** ride on items (`comment_count`, `likes`, `liked`) and on collection summaries (`comment_count`, which counts the collection's thread and its items' threads together). The collection page's budget rose by two trips, in the items' parallel round.
- **The item dialog** holds the item's thread under its note and tags, with a like on the item beside the heading. The collection page folds its own thread to a count under the description. Cards and rows show a comment count in their type line.
- **Writes** go straight to the API from the browser and refresh the thread, then the lists, so counts follow.
- **Account deletion** keeps tombstoning as before. Comments on bare entities stay in the API for agents but have no place in the interface.

## Open questions

1. Should a comment on an item in one collection show, as a quote, when the same thing appears in another collection the viewer can see?
2. Do likes on items count toward marbles (plan 21)?
3. Is fifteen minutes the right edit window, or should the author edit forever with an "edited" mark?
4. Should mentions come in the first version, given del.icio.us's lesson that sending things to people drove use?

## Not in this plan

Rich text, images in comments, reactions beyond a like, comment moderation beyond delete and block, and comments on things outside any collection.
