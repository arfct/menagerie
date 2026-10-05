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
  if (request.kind === "page" && page) {
    // Structured data the page carries needs no server fetch, which matters behind logins and bot walls.
    const local = jsonLdCandidate(page.jsonld, { url, title: page.title || page.og["og:title"] });
    if (local) return [local];
  }
  const found = await api.resolve({ url });
  return found.length ? found : [linkCandidate(url)];
}
