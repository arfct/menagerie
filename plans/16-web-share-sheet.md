# The share sheet is a web page: one Add flow, hosted by whatever shares

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): the bridge gained a `page` field and a `browse` message ([41](41-unified-save.md)); the table below predates them._

_Plan 16. 2026-10-05. Amends [14](14-apps-and-extensions.md), which gave each platform its own native sheet. Decided by the owner on 2026-10-05: the share sheet loads a web view of the product's own Add flow, and the host hands the shared payload in over a JavaScript bridge, so the native code never changes when the flow does._

## Summary

The share sheet on iOS and Android is a web view of `https://menagerie.fyi/share`. The native side collects what was shared (a URL, text, a page's JSON-LD, images), opens the page, and calls one JavaScript function with the payload and the person's token. The page exchanges the token for a session cookie, runs the same Add flow the website runs, and tells the host when it is done. Typed collections (plan 15), the pick list, the collection chooser, and every future change to saving reach the sheets with a deploy, not an app update.

## The received design is three Add flows; the thesis is one

Plan 14 built a compact native sheet per platform that re-implemented resolve, pick, choose, and save. Each was a few hundred lines, and each would drift: the typed chooser landed on the web first and would have needed two ports. The thesis: **the sheet is a front door to `/add`, so let it be `/add`.** A web view costs a moment of load time on a network the share is about to use anyway, and buys one implementation.

## The bridge

The page is `/share`, rendered bare (no shell). It defines `window.menagerie` before React mounts, so a host may call it at any moment after the document starts:

- **Host → page:** `window.menagerie.receive(payload)`, evaluated as JavaScript. Payload, version 1:

  ```
  { version: 1,
    token?: string,                      // the host's OAuth access token; exchanged for a session
    url?: string, title?: string, text?: string,
    description?: string,                // the page's description, when the host read the page itself
    jsonld?: string[],                   // text of each application/ld+json script on the page
    og?: { [property: string]: string },
    images?: [{ name: string, media_type: string, base64: string }],
    files?:  [{ name: string, media_type: string, text: string }] }
  ```

- **Page → host:** `window.menagerie.send(message)`, which finds the host's channel: `window.webkit.messageHandlers.menagerie.postMessage` on iOS, `window.MenagerieHost.post(JSON.stringify(message))` on Android, and `window.parent.postMessage({ menagerie: message }, "*")` when framed. Messages:

  | type | fields | the host |
  | --- | --- | --- |
  | `ready` | `version` | sends the payload (or re-sends it if it already did) |
  | `signin` | | has no token: opens the app's sign-in and dismisses the sheet |
  | `done` | `added`, `name`, `path` | dismisses the sheet |
  | `open` | `url` | opens the URL in the app or the browser, then dismisses |
  | `cancel` | | dismisses |
  | `error` | `message` | shows it and dismisses |

Where a host was handed a bare link (Messages, Mail, and most apps share only the URL), it reads the page itself and fills `title`, `description`, `og`, and `jsonld` as Safari's preprocessing script does. On iOS, `LinkPage` in the share extension fetches the page from the phone, which a bot wall in front of the Worker usually lets through. It follows a shortened link to where it leads, and drops a page that lands on another site, such as a consent page. When the phone gets a wall, or a thin page with a title and nothing else (an app's shell titled "Instagram"), Apple's LinkPresentation framework supplies the title: the one Messages showed in the conversation. Android has no equivalent yet.

The sheet saves to Saved first and then lets the person move the thing to a collection, as a browser bookmark does, with the shared link drawn as an iOS link preview above (plan 40).

The page buffers a payload that arrives before it is listening, and the host re-sends on `ready`, so the order never matters. The token travels only to the product's own origin, and the host refuses navigation away from that origin (a tap on an outside link opens the browser instead).

## Session from a token

`POST /api/auth/session` with the bearer sets the session cookie for that person and answers 204. Only tokens of the first-party clients (plan 14) may do this: a session is wider than a scoped token, and the apps are the product's own. The page calls it when the loader says nobody is signed in and the payload carries a token, then revalidates and the Add flow has its collections. The web view's cookie store persists per host, so most shares skip the exchange.

## What the hosts keep

Collecting attachments (the iOS preprocessing script still reads JSON-LD from Safari pages), the token in the Keychain or the encrypted store, the inbox for images when offline (the page accepts images inline now, so the inbox is the fallback for a failed upload rather than the path), and opening the app or the browser on `open` and `signin`. Everything that drew a list or called the API from the sheet goes.

## Not in this plan

The browser extension's popup, which is already web code with its own token and stays as it is; it could frame `/share` later through the `postMessage` channel. A page-side height report for sheet sizing.

## Steps

1. Web: `/share` bare route with the bridge, `POST /api/auth/session`, the Add flow accepting files and reporting what it saved. Exit: a test that exchanges a first-party token for a session and refuses a personal one; the page in a browser with a fake host receives a payload and saves.
2. iOS: the share extension becomes a `WKWebView` host with a `menagerie` message handler. Exit: the simulator build; a share from Safari saves through the page.
3. Android: `ShareActivity` becomes a `WebView` host with `MenagerieHost`. Exit: `assembleDebug`; a share from Chrome saves through the page.

## Reopens when

The sheet needs to work offline, or load time on a slow network makes the native sheet worth its drift.
