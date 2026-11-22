/**
 * Who sees "Send feedback" (#253). Menagerie has no staging site or preview
 * deploys, so "beta and staging first" (arfct/ops#84) becomes a list of
 * handles, plus every local dev server.
 */
export function feedbackEnabled(handles: string | undefined, handle: string | undefined, dev: boolean): boolean {
  if (dev) return true;
  if (!handle || !handles) return false;
  return handles.split(",").map((h) => h.trim().replace(/^@/, "").toLowerCase()).includes(handle.toLowerCase());
}
