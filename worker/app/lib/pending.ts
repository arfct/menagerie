import type { Candidate } from "./types";

// What a signed-out visitor pasted and chose to save (#126), kept in this
// browser across the sign-in, so /add?pending=1 saves it on return. Kept
// for a day at most, and taken once. Links are not kept here: they go to
// /add?url= and are looked up again signed in, which finds more.

const KEY = "menagerie:pending-save";
const DAY = 86_400_000;

export function keepPending(candidate: Candidate): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), candidate }));
  } catch {
    /* storage refused: the person pastes it again after signing in */
  }
}

export function takePending(): Candidate | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    window.localStorage.removeItem(KEY);
    if (!raw) return null;
    const { at, candidate } = JSON.parse(raw) as { at: number; candidate: Candidate };
    return Date.now() - at < DAY && candidate?.entity_input ? candidate : null;
  } catch {
    return null;
  }
}

/** Where Save sends a signed-out visitor: sign-in, then the Add page, which saves the thing. */
export function saveAfterSignIn(pasted: string, candidate: Candidate): string {
  const isLink = /^https?:\/\/\S+$/i.test(pasted.trim());
  if (!isLink) keepPending(candidate);
  const next = isLink ? `/add?url=${encodeURIComponent(pasted.trim())}` : "/add?pending=1";
  return `/login?next=${encodeURIComponent(next)}`;
}
