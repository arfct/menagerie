import { SignedOut } from "./http";
import type { PageData, SaveRequest } from "./types";

// What the popup hands the share page (plans/41): version 1 of the bridge
// in plans/16, the same payload the iOS share sheet sends, so the popup
// shows the same sheet. The page the person is looking at goes with its URL,
// read by the content script; a selection goes as text; a link or an image
// as its address.

export interface SharePayload {
  version: 1;
  token: string;
  url?: string;
  title?: string;
  description?: string;
  text?: string;
  jsonld?: string[];
  og?: Record<string, string>;
  /** "browse": the page can be opened from the sheet; here, in a new tab. */
  capabilities: string[];
}

export function payloadFor(request: SaveRequest, page: PageData | undefined, token: string): SharePayload {
  const base = { version: 1 as const, token, capabilities: ["browse"] };
  switch (request.kind) {
    case "page": {
      const url = page?.url || request.url;
      return { ...base, url, title: page?.title || undefined, description: page?.description || undefined, jsonld: page?.jsonld ?? [], og: page?.og ?? {} };
    }
    case "selection":
      return { ...base, text: request.text };
    case "link":
    case "image":
      return { ...base, url: request.url };
  }
}

/**
 * The payload as delivered: with a token fresh at the moment of delivery.
 * In Safari the share page acts on nothing without the extension's own
 * token in the payload, never on its frame's cookie (plans/41, #224), so a
 * popup left open must not hand over one that has since expired. Null when
 * signed out: the caller shows sign-in rather than an empty sheet.
 */
export async function deliverable(payload: SharePayload, token: () => Promise<string>): Promise<SharePayload | null> {
  try {
    const fresh = await token();
    return fresh ? { ...payload, token: fresh } : null;
  } catch (e) {
    if (e instanceof SignedOut) return null;
    throw e;
  }
}

/** Whether a message from the framed page is one the popup acts on, with what it needs. */
export type PageMessage =
  /** The page is listening; `page` says which: the share sheet, or the side panel's page (plans/41). */
  | { type: "ready"; page: "share" | "panel" }
  /** The side panel's page asks for the share sheet for the tab in front of it. */
  | { type: "save" }
  | { type: "done" }
  | { type: "cancel" }
  | { type: "signin" }
  | { type: "open"; url: string }
  | { type: "browse"; url: string }
  | { type: "error"; message?: string };

export function pageMessage(data: unknown): PageMessage | null {
  const m = (data as { menagerie?: { type?: unknown; url?: unknown; message?: unknown; page?: unknown } } | null)?.menagerie;
  if (!m || typeof m.type !== "string") return null;
  switch (m.type) {
    case "ready":
      // A page from before `page` was sent is the share sheet.
      return { type: "ready", page: m.page === "panel" ? "panel" : "share" };
    case "save":
    case "done":
    case "cancel":
    case "signin":
      return { type: m.type };
    case "open":
    case "browse":
      return typeof m.url === "string" && /^https?:\/\//.test(m.url) ? { type: m.type, url: m.url } : null;
    case "error":
      return { type: "error", message: typeof m.message === "string" ? m.message : undefined };
    default:
      return null;
  }
}
