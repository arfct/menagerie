import type { Api } from "./api";
import { jsonLdCandidate, linkCandidate } from "./candidates";
import type { Candidate, PageData, SaveRequest } from "./types";

/** Candidates for a request, found the way the web Add flow finds them. */
export async function findCandidates(api: Api, request: SaveRequest, page?: PageData): Promise<Candidate[]> {
  if (request.kind === "selection") {
    const text = request.text.trim();
    if (!/^https?:\/\/\S+$/i.test(text)) return api.resolve({ text });
    request = { kind: "link", url: text };
  }
  const url = (request.kind === "page" && page?.url) || request.url;
  // The page as the person sees it goes with the URL: behind a login or a bot wall the server cannot read it,
  // and with it the server still picks the thing, its identifiers, and its image.
  const pageHint = request.kind === "page" && page ? { url, title: page.title, og: page.og, jsonld: page.jsonld } : undefined;
  try {
    const found = await api.resolve(pageHint ? { url, page: pageHint } : { url });
    if (found.length) return found;
  } catch (err) {
    // Offline or refused: what the page says is still enough to save it.
    const local = pageHint ? jsonLdCandidate(page!.jsonld, { url, title: page!.title || page!.og["og:title"] }) : null;
    if (local) return [local];
    throw err;
  }
  const local = pageHint ? jsonLdCandidate(page!.jsonld, { url, title: page!.title || page!.og["og:title"] }) : null;
  return local ? [local] : [linkCandidate(url)];
}
