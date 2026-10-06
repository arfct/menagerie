import { api } from "./client";
import { platform } from "./platform";
import { findCandidates } from "./save";
import type { Candidate, Collection, PageData, SaveRequest } from "./types";

// The save flow the popup and the side panel share: read the page, find
// candidates, add one to a collection. Each view draws its own states.

export interface Saved {
  candidate: Candidate;
  entityId?: string;
  collection: Collection;
  /** It was in the collection already, so nothing was added. */
  already: boolean;
}

/** Candidates for a request; for a page, the worker reads it through the content script first. */
export async function candidatesFor(request: SaveRequest): Promise<Candidate[]> {
  const page = request.kind === "page" ? await platform.runtime.sendMessage<PageData>({ type: "collect", tabId: request.tabId }) : undefined;
  return findCandidates(api, request, page);
}

/** Adds a candidate to a collection, or to Saved when none is named. */
export async function saveCandidate(candidate: Candidate, collection?: Collection): Promise<Saved> {
  const target = collection ?? (await api.saved());
  const result = await api.addItems(target.id, [candidate]);
  const added = result.added[0];
  const entityId = added?.entity.id ?? candidate.entity_id;
  return { candidate: entityId ? { ...candidate, entity_id: entityId } : candidate, entityId, collection: target, already: !added };
}

/** The worker runs the sign-in, so it survives the popup closing. */
export const signIn = (): Promise<void> => platform.runtime.sendMessage({ type: "signIn" });

export const signOut = (): Promise<void> => platform.runtime.sendMessage<void>({ type: "signOut" }).catch(() => undefined);

export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
