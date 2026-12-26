// Who the frame page talks to (src/README.md, In an app's web view). Framed,
// the page that embeds it, by postMessage. At the top of an app's web view,
// where `parent` is this window itself, the app: a script message handler on
// iOS, a web message listener's object on Android. In a plain browser tab,
// itself, which nothing listens to.
//
// The names are not the share sheet's (`menagerie`, `MenagerieHost`,
// plans/16) on purpose: that host acts on `signin` and `open`, and this page
// draws things that run their own code.
const IOS = "menagerieRender";
const ANDROID = "MenagerieRender";

/** What an app may hear: the renderers' own messages (src/index.d.ts), less `image`, a Blob that neither channel carries. */
const HEARD = ["ready", "rendered", "media_type", "resize", "select", "open", "more", "awake", "draft", "reorder", "lookup", "from", "heart", "batch", "failed"];

/** The part of a message an app hears, or null when that is nothing. */
function forApp(message) {
  const kept = Object.fromEntries(HEARD.filter((k) => message?.[k] !== undefined).map((k) => [k, message[k]]));
  return Object.keys(kept).length ? kept : null;
}

/** The page's host: whether it is an app, and how to post to it. */
export function hostOf(win) {
  const toApp = (send) => ({ app: true, post: (message) => { const m = forApp(message); if (m) send(m); } });
  // A frame has its parent, even inside an app's web view, where iOS shows its handlers to every frame.
  if (win.parent === win) {
    const ios = win.webkit?.messageHandlers?.[IOS];
    if (ios) return toApp((m) => ios.postMessage(m));
    const android = win[ANDROID];
    if (typeof android?.postMessage === "function") return toApp((m) => android.postMessage(JSON.stringify(m)));
  }
  return { app: false, post: (message) => win.parent.postMessage(message, "*") };
}
