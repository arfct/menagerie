export interface EntityInput {
  media_type: string;
  subtype?: string;
  body?: string;
  title?: string;
  aliases?: string[];
}

export interface Candidate {
  media_type: string;
  confidence: number;
  title?: string;
  subtitle?: string;
  entity_id?: string;
  entity_input?: EntityInput;
}

export interface Collection {
  id: string;
  title: string;
  role: string;
}

/** A collection as GET /api/collections and GET /api/me/saved?limit=0 describe it (CollectionSummary in the spec). */
export interface CollectionSummary extends Collection {
  kind: "list" | "ranked" | "saved" | "setup";
  slug: string;
  owner: { handle: string };
  item_count: number;
  updated_at: string;
}

/** The entity fields the side panel shows for an item. */
export interface ItemEntity {
  id: string;
  media_type: string;
  subtype?: string | null;
  title?: string | null;
  preview_url?: string | null;
}

export interface Item {
  id: string;
  entity: ItemEntity;
}

/** A collection with its first page of items (GET /api/collections/{id}). */
export interface CollectionWithItems extends CollectionSummary {
  items: Item[];
  next?: string | null;
}

export interface AddedItem {
  id: string;
  entity: { id: string; media_type: string; subtype?: string | null; title?: string | null };
}

export interface AddResult {
  added: AddedItem[];
  skipped: unknown[];
}

export interface Tokens {
  access: string;
  refresh: string;
  /** Epoch milliseconds. */
  expires_at: number;
}

/** What the content script reads from the page it runs in. */
export interface PageData {
  url: string;
  title: string;
  selection: string;
  /** The text of each <script type="application/ld+json">. */
  jsonld: string[];
  og: Record<string, string>;
  /** The page's own description, from <meta name="description">, when it has one. */
  description?: string;
}

export type SaveRequest =
  | { kind: "page"; url: string; tabId?: number }
  | { kind: "link"; url: string }
  | { kind: "selection"; text: string; url: string }
  | { kind: "image"; url: string };

/** Popup or content script to the service worker. */
export type WorkerMessage =
  | { type: "collect"; tabId?: number }
  | { type: "signIn" }
  | { type: "signOut" }
  | { type: "takePending" }
  | { type: "oauthReturn"; code: string; state: string };

/** Service worker to the content script. */
export type ContentMessage = { type: "collect" };
