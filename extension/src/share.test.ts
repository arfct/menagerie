import { describe, expect, it } from "vitest";
import { pageMessage, payloadFor } from "./share";

describe("the share payload", () => {
  it("sends the page with what the content script read, and asks for browsing", () => {
    const page = { url: "https://shop.example/kettle", title: "Kettle", selection: "", jsonld: ['{"@type":"Product"}'], og: { "og:image": "https://shop.example/k.jpg" }, description: "A kettle" };
    expect(payloadFor({ kind: "page", url: "https://shop.example/kettle", tabId: 1 }, page, "tok")).toEqual({
      version: 1, token: "tok", capabilities: ["browse"], url: "https://shop.example/kettle", title: "Kettle", description: "A kettle", jsonld: ['{"@type":"Product"}'], og: { "og:image": "https://shop.example/k.jpg" },
    });
  });

  it("sends a selection as text, and a link or an image as its address", () => {
    expect(payloadFor({ kind: "selection", text: "Lentil soup", url: "https://x.example/" }, undefined, "t")).toMatchObject({ text: "Lentil soup" });
    expect(payloadFor({ kind: "selection", text: "Lentil soup", url: "https://x.example/" }, undefined, "t").url).toBeUndefined();
    expect(payloadFor({ kind: "link", url: "https://maps.app.goo.gl/abc" }, undefined, "t")).toMatchObject({ url: "https://maps.app.goo.gl/abc" });
    expect(payloadFor({ kind: "image", url: "https://x.example/i.jpg" }, undefined, "t")).toMatchObject({ url: "https://x.example/i.jpg" });
  });
});

describe("messages from the share page", () => {
  it("reads the bridge's messages and refuses anything else", () => {
    expect(pageMessage({ menagerie: { type: "ready", version: 1 } })).toEqual({ type: "ready", page: "share" });
    expect(pageMessage({ menagerie: { type: "ready", version: 1, page: "panel" } })).toEqual({ type: "ready", page: "panel" });
    expect(pageMessage({ menagerie: { type: "save" } })).toEqual({ type: "save" });
    expect(pageMessage({ menagerie: { type: "open", url: "https://menagerie.fyi/saved" } })).toEqual({ type: "open", url: "https://menagerie.fyi/saved" });
    expect(pageMessage({ menagerie: { type: "browse", url: "javascript:alert(1)" } })).toBeNull();
    expect(pageMessage({ menagerie: { type: "nope" } })).toBeNull();
    expect(pageMessage({ other: true })).toBeNull();
  });
});
