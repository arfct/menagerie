# extension

The browser extension: "Save to Menagerie" from the toolbar, the context menu, and the page. One Manifest V3 source, two targets. Plan: [plans/14-apps-and-extensions.md](../plans/14-apps-and-extensions.md).

- `src/`: the popup, the service worker, the content script that reads the page's structured data, and `platform/` (the browser API behind one interface).
- `targets/chrome/`, `targets/safari/`: each browser's manifest and static files.
- `dist/<target>/`: build output, gitignored. Chrome loads `dist/chrome` unpacked; `apple/MenagerieSafari` bundles `dist/safari`.

```
npm run build -w extension
```

Signs in over OAuth 2.1 with PKCE against the product Worker; it never sees a session cookie.
