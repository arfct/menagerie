# Menus, popovers, and dialogs on Base UI

_Plan 31. 2026-10-09. Built 2026-10-09. Replaces the four hand-rolled surfaces in `worker/app/components` (`Menu`, `Popover`, `ContextMenu`, `Dialog`) with one set built on [Base UI](https://base-ui.com) (`@base-ui/react`), styled as the app's own. Siblings: [09](09-web-app.md) (components), [20](20-tags-and-type-display.md) (view settings), [30](30-sections.md) (section menus, the first to want a submenu)._

## Summary

The app has grown four separate overlay implementations: a simple anchored `Menu` (58 lines), a positioned `Popover` (91), the app-wide `ContextMenu` with long-press, keyboard, and flip-to-fit (244), and a `<dialog>`-based `Dialog` (44). Each solves placement, dismissal, focus, and keyboard on its own, none supports a submenu, a radio group inside a menu, or a dialog opened over another; and the view settings had to invent a rows-and-disclosure form because a menu could not hold a pulldown.

The owner asked (2026-10-09) for menus like iPadOS's: a rounded container in the app's materials, an icon column at the left, pulldown selectors and submenus, and when a submenu opens the containing menu stepping back a little as a stack; the same stepping back for a dialog opened over a dialog.

Base UI gives all of it, unstyled: `Menu` with `SubmenuRoot`/`SubmenuTrigger`, `RadioGroup`/`RadioItem`, `CheckboxItem`, `Group`/`GroupLabel`, `Separator`, `LinkItem`; `ContextMenu`; `Popover`; `Dialog` with nested dialogs reported on the parent as `[data-nested-dialog-open]` and `var(--nested-dialogs)` (the count), which is exactly the stack; and `Select` for a pulldown outside a menu. v1.9, React 17–19, from the MUI team, tree-shakeable per component, no styles of its own. Alternatives weighed: Radix (ESM-only troubles with Cloudflare Workers SSR in the past, nested-dialog styling by hand), React Aria (heavier, its own hooks model), Headless UI (no submenu). Base UI is the one whose primitives match the ask without adapters.

## Decisions

- **One package, four parts.** `@base-ui/react/menu`, `/context-menu`, `/popover`, `/dialog`. `Select` only where a form needs a pulldown (the Details dialog's "Holds"), not in this plan's first pass.
- **The app's components keep their names and props where they can.** `Menu`, `MenuItem`, `MenuLink`, `Popover`, `Dialog`, `ContextMenuProvider`/`useMenuDeps` stay the import surface; callers change only where they gain something (a submenu, a radio group). `MenuEntry` (the declared-entries shape the context menu takes) grows `{ submenu: MenuEntry[] }` and `{ radio: { value, options, onChange } }`.
- **Style is the app's, in `app.css`, on Base UI's data attributes** (`data-highlighted`, `data-open`, `data-starting-style`, `data-ending-style`, `data-nested-dialog-open`). No Base UI CSS. The container: `--radius-lg` (14px), the surface-container color at ~92% with `backdrop-filter: blur(20px) saturate(1.4)` (the iPadOS material; falls back to the opaque surface where `backdrop-filter` is unsupported), a 1px outline-variant hairline, the existing elevation shadow. Rows 44px on touch, 36px with a pointer; the icon column 20px at the left, fixed width so labels align whether or not a row has an icon; a chevron at the right of a submenu trigger; a check at the left of the chosen radio item, in the icon column.
- **The stack.** A submenu opens beside its trigger with a pointer; on a narrow or touch screen it opens *over* the menu, and the parent scales to 0.96 and dims (`[data-open] > .menu-popup:has(+ [data-submenu-open])`, or the parent `Popup`'s own `data-nested` attribute if Base UI exposes one; else a class set from `onOpenChange`). A dialog over a dialog: the parent scales by `calc(1 - 0.04 * var(--nested-dialogs))` and translates up `calc(8px * var(--nested-dialogs))`, its backdrop staying put (Base UI draws no backdrop for nested dialogs); the page behind keeps receding as `useDimPage` has it.
- **Pulldown selectors in a menu are radio groups** with a group label: "View · List" as the label, then the options as radio items. The view settings popover (plans/20) becomes a menu of groups: View, Sort, Cards show, Shape, Pictures sit, Frames, Captions, then the actions. The rows-and-disclosure `ViewSettings` form goes; the Collections page's order menu uses the same.
- **The context menu keeps its openers** (right click, long press, menu key, Shift+F10; the "more" button on collection cards was dropped 2026-10-29 as redundant, and touch screens turn off the browser's long-press callout on anything with a menu so the press reaches it) through Base UI's `ContextMenu.Trigger` plus the app's own long-press and keyboard handling where Base UI stops short; one open at a time still.
- **Dialogs become controlled** (`open`/`onOpenChange`) as they already are in practice (every caller holds `editing`/`confirmDelete` state); the native `<dialog>` goes, and with it the platform focus trap, which Base UI replaces.
- **Escape and outside click** behave as now: close the topmost surface only. Base UI handles this per layer.

## Steps

1. Add `@base-ui/react`; `Menu`/`MenuItem`/`MenuLink`/`MenuGroup`/`MenuRadio`/`Submenu` on Base UI's Menu with the app's styles; the section menu (plans/30) gains a "View" radio group and a "Move" submenu; the collection page's ⋯ menu moves to it. Screenshots with a pointer and at phone width.
2. `Popover` on Base UI's Popover; the view settings as menu groups; `ViewSettings` removed; the Collections page's order menu.
3. `ContextMenuProvider` on Base UI's ContextMenu with `MenuEntry` extended (submenu, radio); every `itemEntries` caller unchanged.
4. `Dialog` on Base UI's Dialog, nested stack styled; a dialog opened over a dialog (the share sheet's "are you sure?") gets it for free.
5. Remove the hand-rolled code; the `useDimPage` hook stays for the page itself.

## Done so far

Step 1. `Menu`, `MenuItem`, `MenuLink` (now `to` or `href`), `MenuSeparator`, `MenuGroup`, `MenuRadio`, `Submenu` on Base UI's Menu; the section menu's View as a radio group and Move as a submenu; the page menu's three exports as a submenu. A menu opened inside a native `<dialog>` portals into that dialog (the top layer would cover a body portal) until step 4 replaces the dialog. Submit items (`type="submit"` inside a form) render as real buttons. Menus mount at `z-index: 80`.

Step 4. `Dialog` on Base UI's `Dialog`: `open` is always `true` (the caller mounts/unmounts it), `modal`, with a `Backdrop` that only takes the outside click (`useDimPage` still does the page's recede). A dialog opened over a dialog (details → delete, share → the "are you sure?" confirm) is tracked by a small module-level stack keyed on each instance's `useId()`; the number still open after a given dialog becomes `data-below`/`--nested-dialogs`, which `app.css` already scaled and dimmed from the native-`<dialog>` version. Verified in the running app (not just typecheck/lint/test): a dialog opened from a menu item traps and receives focus correctly, Tab cycles within it, Escape closes only the top one and restores the one beneath to full scale, and focus returns to the menu's trigger button on full close. One trap for next time testing this: Base UI's own initial-focus goes through `requestAnimationFrame`, which browsers never fire for a backgrounded/hidden tab — a focus check against an automated but not-foregrounded tab will read as broken when the real behavior is fine; use `Target.activateTarget` (or equivalent) to make the tab visible before trusting a negative result.

Steps 2, 3, and 5 shipped in the same merge as step 4 (#95): `Popover` on Base UI's Popover, the view settings as menu groups (with the Sort row from plans/11), the context menu on Base UI's Menu with submenu and radio entries, and the hand-rolled code removed.

## What review settled

A review after the merge (2026-10-09) found and fixed:

- **A closing menu took focus back from what it opened.** "Add something" in the rail's plus menu and "Add to this section" opened the Add flow, which focused its field; the menu, closing, then returned focus to its trigger, so typing went nowhere. `returnFocus` (in `Menu.tsx`, used by menus and the context menu) gives focus back only when nothing else has claimed it: no dialog or Add flow is open, and focus is still in the menu or nowhere.
- **Viewers lost the section's link.** The old header showed "Link to this section" to everyone; the section's dots showed only to editors. The dots now show to anyone, with a reduced menu: "Copy link to section" for a viewer, "Add to this section" for an editor, and the view and place for the admin. "Copied" stays visible, the menu staying open for that item.
- **A submit item rendered a `<button>` Base UI didn't expect** (a console error on Duplicate); it is now marked `nativeButton`.
- **The empty default section hid in any order.** It steps aside only in hand order, or once every page is loaded, since in another order its things may be on a page not yet fetched.
- **Leftovers:** the native-`<dialog>` portal code in `Menu`, `Popover`, and `ContextMenu` (no native dialog remains); a dialog's title is now its accessible name whatever it holds (`Dialog.Title`); the reset row reads "Use type's defaults" or "Use your default".

## Open questions

- ~~Keep the native `<dialog>` for the share sheet?~~ — no; step 4 moved it to Base UI's `Dialog` along with everything else, including its own nested "are you sure?" confirm, confirmed stacking correctly.
- ~~Where the submenu's stack animation lives~~ — settled in step 1: the parent popup is told nothing, but its `SubmenuTrigger` carries `data-popup-open`, so `.menu-popup:has(> .menu-submenu[data-popup-open])` steps the parent back with no state of our own.

## Not in this plan

Select/Combobox for the Add composer's collection picker; a Drawer for the phone's Add sheet (Base UI has one; later); tooltips.
