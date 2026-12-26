import { test } from "node:test";
import assert from "node:assert/strict";
import { hostOf } from "../scripts/host.js";

// Who the frame page talks to (src/README.md, In an app's web view): the page
// that embeds it, an app whose web view it fills, or, in a plain tab, itself.

const page = (extra = {}) => {
  const win = { heard: [], postMessage(m, origin) { this.heard.push([m, origin]); }, ...extra };
  win.parent ??= win;
  return win;
};
const ios = (sent) => ({ messageHandlers: { menagerieRender: { postMessage: (m) => sent.push(m) } } });

test("framed, messages go to the parent as they are, whatever a web view offers", () => {
  const parent = page();
  const sent = [];
  const host = hostOf(page({ parent, webkit: ios(sent), MenagerieRender: { postMessage: (m) => sent.push(m) } }));
  assert.equal(host.app, false);
  const image = { image: new Blob(["png"]) };
  host.post({ ready: true });
  host.post(image);
  assert.deepEqual(parent.heard[0], [{ ready: true }, "*"]);
  assert.equal(parent.heard[1][0], image);
  assert.deepEqual(sent, []);
});

test("a plain tab posts to itself, as it did", () => {
  const win = page({ webkit: { messageHandlers: {} } });
  const host = hostOf(win);
  assert.equal(host.app, false);
  host.post({ ready: true });
  assert.deepEqual(win.heard, [[{ ready: true }, "*"]]);
});

test("the share sheet's channels are not this page's", () => {
  const refuse = () => assert.fail("posted to the share sheet's host");
  assert.equal(hostOf(page({ webkit: { messageHandlers: { menagerie: { postMessage: refuse } } } })).app, false);
  assert.equal(hostOf(page({ MenagerieHost: { post: refuse } })).app, false);
});

test("an iOS web view gets each message as an object", () => {
  const sent = [];
  const win = page({ webkit: ios(sent) });
  const host = hostOf(win);
  assert.equal(host.app, true);
  host.post({ ready: true });
  host.post({ rendered: true, media_type: "text/plain" });
  assert.deepEqual(sent, [{ ready: true }, { rendered: true, media_type: "text/plain" }]);
  assert.deepEqual(win.heard, []);
});

test("an Android web view gets each message as JSON", () => {
  const sent = [];
  const win = page({ MenagerieRender: { postMessage: (m) => sent.push(m) } });
  const host = hostOf(win);
  assert.equal(host.app, true);
  host.post({ resize: 640 });
  assert.deepEqual(sent, ['{"resize":640}']);
  assert.deepEqual(win.heard, []);
});

test("an app hears the render messages and nothing else", () => {
  const sent = [];
  const host = hostOf(page({ webkit: ios(sent) }));
  const known = { select: "a", open: "b", more: true, awake: true, draft: { body: "x", title: null }, reorder: ["a"], lookup: { class: "Person", q: "Ada" }, from: { class: "Movie", sameAs: "wikidata:Q1" }, heart: { part: "p", emoji: null } };
  host.post({ ...known, type: "signin", token: "t", url: "https://example.com" });
  host.post({ image: new Blob(["png"]) });
  host.post({ type: "open", url: "https://example.com" });
  host.post(null);
  assert.deepEqual(sent, [known]);
});
