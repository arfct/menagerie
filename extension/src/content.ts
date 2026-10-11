import type { ContentMessage, PageData } from "./types";

// This file bundles to a classic script injected on demand, so it imports no
// runtime module: anything shared would become a chunk it cannot load.

declare global {
  interface Window {
    __menagerieContent?: true;
  }
}

function collect(): PageData {
  const jsonld = Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
    .map((s) => s.textContent ?? "")
    .filter((t) => t.trim());
  const og: Record<string, string> = {};
  for (const meta of document.querySelectorAll('meta[property^="og:"], meta[name^="og:"]')) {
    const key = meta.getAttribute("property") ?? meta.getAttribute("name");
    const value = meta.getAttribute("content");
    if (key && value && !(key in og)) og[key] = value;
  }
  const description = document.querySelector('meta[name="description"]')?.getAttribute("content") ?? undefined;
  return { url: location.href, title: document.title, selection: String(getSelection() ?? ""), jsonld, og, description };
}

// Injected on every click, so the listener registers once per page.
if (!window.__menagerieContent) {
  window.__menagerieContent = true;
  chrome.runtime.onMessage.addListener((message: ContentMessage, _sender, sendResponse) => {
    if (message?.type === "collect") sendResponse(collect());
  });

  // The tab-based sign-in (Safari) lands here; the worker finishes it.
  if (location.pathname === "/oauth/app") {
    const q = new URLSearchParams(location.search);
    const code = q.get("code");
    const state = q.get("state");
    if (code && state) void chrome.runtime.sendMessage({ type: "oauthReturn", code, state });
  }
}

export {};
