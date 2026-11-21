# Framed: a minimal shell

_Plan 70. 2026-11-21. Built. Amends [53](53-responsive-shell.md) (the column's states) for a page inside a frame; builds on plan 66 (who may frame the site) and [67](67-embed-context.md)._

## Why

An embedding host shows a Menagerie page in a panel beside its own interface, often 400 to 900 pixels wide. There the 280-pixel column, or even its 80 pixels of icons, takes room the page needs, and the parts of the shell that are about the browser (installing the app, a bookmarklet) or about introducing Menagerie mean little. The person in the frame came to look at a collection or a thing, and maybe to save it.

## Decisions

1. **Framed means `window.parent !== window`**, as `lib/framed.ts` reads it: any frame `frame-ancestors` allows, an embedding host or an extension's panel. A WebView whose `window.parent` is itself (the hosts' phone apps, plan 67) is not framed and keeps the full shell.
2. **Known before paint.** The column's head script (`lib/rail.ts`, `RAIL_SCRIPT`) sets `<html data-framed>` and the column's state before the body is drawn, and the minimal shell is CSS keyed on those attributes, so the first paint in a frame is already minimal; React's `useFramed` follows after mount for what CSS can't do. The server can't know, so the markup is the same for both.
3. **The column is hidden in a frame, at every width.** A third state beside open and collapsed, `data-rail="hidden"`: from 640 pixels up no column and no 80-pixel icons, the page takes the frame's whole width with a 24-pixel gutter, and the mark sits where the wordmark was. Under 640 the phone shell is unchanged.
4. **The person can still open it.** The mark opens the column (from 640 up) or the push menu (under 640), as it does at the top level; the band's sidebar button, labelled Hide sidebar in a frame, hides it again rather than collapsing it to icons. The choice is kept in `sessionStorage` (`framedRail`), so it lasts while the host's tab does, and never in `localStorage` (`rail`), the choice for visits at the top level, which a frame neither reads nor writes. Where storage is blocked the choice holds for the page.
5. **What a frame drops:**
   - The column, by default (3).
   - The band's extra height: 64 pixels, a phone's, at every width, one row; the dialog for an open item hangs from it (`--band-top`).
   - The page's 40-pixel margins from 640 up, to 24, and the view title's 240-pixel minimum, which lined the band up with the column that isn't there.
   - **Save from anywhere** (`SaveAnywhere`): installing the app and the bookmarklet are about the browser, not the frame.
   - The field of types behind the signed-out home (`About`): decoration that runs WebGL in a panel; the pitch, the paste box, See one and Start collecting stay.
6. **What a frame keeps:** the band's title and caption, a page's actions (people, plus, heart, comments, share, More), the account and the bell (in the band while the column is hidden, as on a phone), Sign in and Sign in to save (the framed sign-in of plan 67; on a collection the second is the save action itself, so it stays though the band also signs in), the item dialog and its tabs, menus, the signed-in Gallery (a destination, not a pitch), and search, which is the first row of the column and the push menu one tap away. There is no footer to drop: legal pages are linked from Support in the account menu.

## Not in this plan

- A host asking for the full shell, or a narrower one, by URL or message.
- Remembering the framed choice across the host's sessions (it would need storage the frame may not have).
- The extensions' own panel and share pages, which draw no shell.

## Tests

`worker/tests/framed-shell.test.ts`: `railFor` at the top level and in a frame, at both widths; what closing does in each; where each choice is kept; the head script run against stand-in globals (marks a framed page, hides the column whatever the top-level choice, shows it when opened this session, leaves a top-level page as plan 53 has it, and agrees with `railFor` in every case); `setRail` in a frame writing the session key and leaving `rail` alone; the CSS keyed on the attributes. In a browser, the plan 67 harness on `http://localhost:3000` framing the dev server at 900 × 800 and 400 × 800, signed in, with the top-level choice set to collapsed: on a collection and with an item open, the column hidden and the page the frame's width; the head script's attributes and a hidden column recorded at DOMContentLoaded and the first animation frames, before React hydrates; the mark opening the column (900) and the push menu (400); the opened column surviving a reload in the frame, and hiding again; the same collection at the top level still collapsed, and open with no choice; the signed-out home framed without its field.
