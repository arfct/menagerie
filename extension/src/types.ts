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
