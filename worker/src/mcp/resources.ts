import type { Env } from "../../workers/env";
import { api } from "../api";
import type { Viewer } from "../auth/viewer";
import { LIST_MEDIA_TYPE } from "../entities/types";

// Resources are GET routes under a URI scheme (plans/06). Reads go through
// the API in process, so roleFor decides what comes back.

/** The scheme follows the domain, menagerie.fyi (plans/05, 06). */
export const SCHEME = "menagerie";
/** The scheme resources had before; still read, so an agent that kept a URI keeps working. */
export const OLD_SCHEME = "collections";

export const templates = [
  { uriTemplate: `${SCHEME}://collection/{id}`, name: "Collection", description: "A collection with its items.", mimeType: "application/json" },
  { uriTemplate: `${SCHEME}://entity/{id}`, name: "Entity", description: "An entity's record; its bytes are at the API.", mimeType: "application/json" },
  { uriTemplate: `${SCHEME}://person/{handle}`, name: "Person", description: "A person's profile and your relationship to them.", mimeType: "application/json" },
  { uriTemplate: `${SCHEME}://types/{type}`, name: "Type schema", description: "One type's schema by its class (Palette, Recipe) or media type (text%2Fmarkdown): what to write, its properties, a JSON Schema, and an example. Read before writing a type for the first time.", mimeType: "application/json" },
];

export const fixed = [
  { uri: `${SCHEME}://me`, name: "Me", description: "The connected person.", mimeType: "application/json" },
  { uri: `${SCHEME}://me/saved`, name: "Saved", description: "Everything you have saved, with your marks on each (want, done, own, like).", mimeType: "application/json" },
  { uri: `${SCHEME}://me/feed`, name: "Feed", description: "Activity from the people you added to Friends.", mimeType: "application/json" },
  { uri: `${SCHEME}://types`, name: "Types", description: `Every type by both of its names, its class and its media types: what to write, the shape of a body, card fields, ancestors, and the identifiers it may carry. ${SCHEME}://types/{type} has one type's full schema.`, mimeType: "application/json" },
];

/** Maps a resource URI to an API path, or null. */
export function pathForUri(uri: string): string | null {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return null;
  }
  if (u.protocol !== `${SCHEME}:` && u.protocol !== `${OLD_SCHEME}:`) return null;
  const host = u.hostname || u.pathname.split("/")[0];
  const rest = (u.hostname ? u.pathname : u.pathname.slice(host.length)).replace(/^\/+/, "").split("/").filter(Boolean);
  switch (host) {
    case "me":
      if (rest.length === 0) return "/me";
      if (rest[0] === "saved" || rest[0] === "feed") return `/me/${rest[0]}`;
      return null;
    case "types": {
      // A media type's slash arrives as two segments or encoded; either names one type.
      if (rest.length === 0) return "/types";
      try {
        return `/types/${encodeURIComponent(decodeURIComponent(rest.join("/")))}`;
      } catch {
        return null;
      }
    }
    case "collection":
      return rest.length === 1 ? `/collections/${encodeURIComponent(rest[0]!)}` : null;
    case "entity":
      return rest.length === 1 ? `/entities/${encodeURIComponent(rest[0]!)}` : null;
    case "person":
      return rest.length === 1 ? `/people/${encodeURIComponent(rest[0]!)}` : null;
    default:
      return null;
  }
}

/** The collection id a URI names, for subscriptions. */
export function collectionIdOf(uri: string): string | null {
  const m = /^(?:menagerie|collections):\/\/collection\/([0-9A-Z]{26})$/.exec(uri);
  return m ? m[1]! : null;
}

export async function listResources(env: Env, viewer: Viewer) {
  const rows = await env.DB.prepare("SELECT id, title FROM entity WHERE media_type = ? AND owner_id = ? AND subtype <> 'saved' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 100")
    .bind(LIST_MEDIA_TYPE, viewer.personId)
    .all<{ id: string; title: string | null }>();
  return [
    ...fixed,
    ...rows.results.map((r) => ({ uri: `${SCHEME}://collection/${r.id}`, name: r.title ?? r.id, mimeType: "application/json" })),
  ];
}

export async function readResource(env: Env, ctx: ExecutionContext, authorization: string, uri: string): Promise<{ status: number; text: string }> {
  const path = pathForUri(uri);
  if (!path) return { status: 404, text: JSON.stringify({ error: "not_found", message: `Unknown resource ${uri}` }) };
  const res = await api.request(`http://mcp.internal/api${path}`, { headers: { authorization, accept: "application/json" } }, env, ctx);
  return { status: res.status, text: await res.text() };
}
