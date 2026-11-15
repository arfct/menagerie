# Restoring the database

The `collections` D1 database (id `776c1fa5-bb72-499d-9671-fde74fcd6627`) is backed up by D1 Time Travel: always on, no cost, any minute within the last 30 days. There is nothing to schedule. This page is the procedure and the log of drills. Run every command from `worker/`.

A restore overwrites the live database in place and cancels in-flight queries, so the site returns errors for writes while it runs. It is the last resort after a bad migration, a `DELETE` or `UPDATE` with no `WHERE`, or a bug that damaged rows. For one lost row, prefer a targeted fix (see "Smaller repairs").

## Before you start

1. Confirm the database is on the new storage backend: `npx wrangler d1 info collections` shows `version: production`.
2. Stop writes if you can. Merging to `main` deploys automatically, so say so before anything else lands, and do not merge while restoring.
3. Pick the target time in UTC, before the damage and after the last state you want to keep. Check the activity log or the first bad request in Workers observability.

## 1. Note where you are now

```
npx wrangler d1 time-travel info collections
```

Record the current bookmark. The restore also prints it as the "previous bookmark", and restoring to it undoes the restore. Bookmarks sort oldest to newest and can advance without any write, so a newer bookmark does not mean the data changed.

## 2. Count rows before

Read-only, against production:

```
npx wrangler d1 execute collections --remote --command "select (select count(*) from entity) as entity, (select count(*) from edge) as edge, (select count(*) from person) as person, (select count(*) from access_grant) as access_grant, (select count(*) from activity) as activity"
```

Swap in the tables that matter for the incident (a table name that does not exist fails the whole statement; the list is in `worker/migrations`). Keep the output.

## 3. Find the bookmark for the target time

```
npx wrangler d1 time-travel info collections --timestamp="2026-11-15T17:00:00Z"
```

The same timestamp always maps to the same bookmark. Write the bookmark in the Drills table or the incident note.

## 4. Restore

```
npx wrangler d1 time-travel restore collections --bookmark=<bookmark>
```

(`--timestamp=<unix or RFC3339>` also works and derives the bookmark.) It asks for confirmation, then prints the bookmark it restored to and the previous bookmark. Save the previous bookmark: `restore --bookmark=<previous>` undoes this step.

## 5. Verify

1. Rerun the row-count query from step 2 and compare. Rows created after the target time are gone, and that is the cost of the restore. Everything before it should match the counts you expected.
2. `curl -s https://menagerie.fyi/api/health` answers `{"ok":true,...}`.
3. `npx wrangler d1 migrations list collections --remote` reports nothing pending. A restore to before a migration puts that migration back to pending, and the next deploy re-applies it. If the migration was the problem, fix it on `main` before the next deploy runs.
4. Open a known collection logged out and logged in, and sign in once.

## How R2 relates

Time Travel covers D1 only. R2 (`collections-bytes`) has no point-in-time restore and is not rolled back.

- Entity bytes and derived objects (previews, exports, OG cards, resolver caches) are written under content-hash or revision keys and are not deleted when a row is removed, apart from the race in `entities/store.ts` where a duplicate write removes its own object. A restore to an earlier time therefore finds every object its rows point to, and leaves behind objects for rows that no longer exist. Those orphans are harmless.
- The risk is the other direction: if a purge or a lifecycle rule has removed bytes since the target time, a restored row can point at a missing object. Check that no R2 lifecycle rule or purge job deleted objects in the window, and sample a few restored rows with images or uploads.
- Sessions, sign-in tokens, and OAuth codes live in D1, so a restore signs people out or back in according to the target time. Say so if you announce it.

## Smaller repairs

A restore cannot be attached beside the live database, so it is all or nothing. To recover a few rows, restore, export what you need with `npx wrangler d1 export collections --remote --output=<file>`, undo the restore with the previous bookmark, and re-insert by hand. Writes made between the restore and the undo are lost, so do this only when a full restore would lose more.

## Drills

Run the whole procedure once against production in a quiet hour (restore to a bookmark a minute or two old, then verify), and again after any change to the schema's shape. The first drill needs the production account, so it is the owner's step.

| Date (UTC) | Bookmark restored to | Row counts before | Row counts after | Notes |
| ---------- | -------------------- | ----------------- | ---------------- | ----- |
|            |                      |                   |                  |       |
