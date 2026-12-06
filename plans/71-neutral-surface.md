# The neutral background

_Plan 71. 2026-12-06. Built. Amends [09](09-interface.md) (Color) and [20](20-tags-and-type-display.md) (the display fields)._

## Summary

The page's surfaces tint toward the seed green: `#eceee4` in light and `#121511` in dark (plan 09). A palette, a marble, or a photograph reads differently on that tint than on gray. A viewer can now set every page on a neutral background, and a collection's owner can set one collection neutral for everyone who opens it.

## Decisions

- **Neutral means the surface family without the tint.** The page is `#fafafa` in light and `#111111` in dark. The container tiers, on-surface, outline, inverse, menu, and dialog tokens move to grays at the same steps. Primary, secondary, tertiary, and error keep the seed, because they carry meaning (plan 05, visual rule 1).
- **A viewer's setting.** Settings, Appearance, has a Background row under the theme: Tinted (default) or Neutral. Like the theme, it is kept per device in `localStorage` (`surface`) and applied before first paint by the head script, as `data-surface="neutral"` on `<html>`.
- **A collection's setting.** A display field, `surface`: `tinted` (default) or `neutral` (spec `Display.surface`). It is in View settings as Background, lasts for the visit like every display field, and the owner keeps it with Save as default; agents set it through `update_collection`'s `display`. While the collection's page shows, including a thing opened inside it, `data-page-surface="neutral"` is on `<html>`; leaving the page removes it.
- **Neutral wins.** Either attribute turns the page neutral. A collection set to Tinted doesn't override a viewer who chose Neutral.
- **Renderers repaint.** Both changes fire `themechange`, so a renderer that reads `--md-surface` (the gallery, the marble floor) takes the new color.

## Not done

- The `theme-color` meta tags still name the tinted surfaces, so a phone's browser bar stays tinted on a neutral page.
- No type defaults to neutral. Palettes and marbles are the candidates.
