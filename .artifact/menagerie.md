---
title: Menagerie
date: 2026-10
status: released
category: product
tags: [web]
url: https://menagerie.fyi
media:
  - src: marbles.png
    caption: A collection of twelve marbles, listed with their notes on the left and laid out as a tray on the right
    alt: A web page titled Marbles with a list of named marbles beside a grid of twelve glass marbles in three rows
  - src: palettes.png
    caption: A collection of colour palettes, each drawn as a row of swatches beside the list
    alt: A web page titled Palettes for the flat with six palettes listed on the left and six rows of colour swatches on the right
  - src: gallery.png
    caption: The home page at menagerie.fyi, with miniatures of the types of thing a person can keep
    alt: A pale green page with the words collect anything, a field to paste a link, and small 3D models of a map pin, a paint palette, a turntable, a cooking pot and a stack of books
credits: [alcor]
unconfirmed: [date, status]
---

Menagerie stores each thing a person keeps once, with its type, and a collection is an ordered set of those things with a note on each. The types include places, books, films, recipes, wines, typefaces, colour palettes and prompts. When every thing in a collection shares a type, the collection can be shown in that type's own view, so places appear on a map and palettes as rows of swatches, as in the second image.

One type, the marble, has no source page anywhere else. Its record is a colour and a seed, from which a shader draws a glass sphere as a swirl, a cat's eye or a ribbon core, and the same record always draws the same marble. The first image shows twelve of them in a tray.

A collection of one type can also be ranked. Menagerie asks which of two things a person likes more until every thing has a place, then scores each from 0 to 10. Language models connect through an MCP server at menagerie.fyi/mcp, as clients of the same API the site uses. A collection is private until its owner shares it with friends, by link or with everyone, and it exports as JSON, CSV, Markdown, GeoJSON or KML.

Menagerie runs in a browser at menagerie.fyi, where a visitor signs in with Google or Apple. Until 3 October 2026 it was named Collections.

TypeScript, React, TanStack Start, Cloudflare Workers, D1, R2, three.js. 2026.
