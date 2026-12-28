import { useEffect } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { EntityDetail, readsAsDocument } from "../components/EntityDetail";
import { drawsMap } from "../components/Renderer";
import { thingView, useEmbedContext } from "../lib/embedContext";
import { entityHead } from "../lib/meta";
import { entityQuery } from "../lib/queries";
import { holdNeutralPage } from "../lib/theme";
import { typeMeta } from "../lib/types";
import { canonicalThingPath, entityPath, idOfSegment } from "../lib/urls";

// An entity on its own (plans/10, URLs) at /e/{title-slug}-{id} (plans/68):
// the bare id and any older slug redirect to that form. The same content as the dialog,
// with provenance and the friends' marks. Marks and add-to-list post from
// EntityDetail. A public record is shared from here, by this address
// (plans/69): its Share button sends it, signed in or out. Anything else, a
// recipe say, opens for others only in a collection, so Share sends its
// address inside one, where it opens full screen. The title, the
// provenance, and the record's bytes are EntityDetail's (plans/74).

export const Route = createFileRoute("/e/$id")({
  // The thing's tab (plans/67), read by EntityDetail.
  validateSearch: (s: Record<string, unknown>): { tab?: "links" } => (s.tab === "links" ? { tab: "links" } : {}),
  loader: async ({ context, params, location }) => {
    const data = await context.queryClient.fetchQuery(entityQuery(idOfSegment(params.id)));
    const canonical = data ? canonicalThingPath(location.pathname, data.entity) : null;
    if (canonical) throw redirect({ href: `${canonical}${location.searchStr}`, replace: true, statusCode: 301 });
    return data;
  },
  // Never indexed (plans/69): a thing's page is reached by its link.
  head: ({ loaderData }) => (loaderData ? entityHead(loaderData.entity, true, `${loaderData.origin}${entityPath(loaderData.entity)}`) : { meta: [{ title: "Not found" }] }),
  component: EntityPage,
});

function EntityPage() {
  const { entity: e, marks, friends, collections, signedIn, linkExport, share } = Route.useLoaderData();
  const { tab } = Route.useSearch();
  // A document (a recipe) reads on the neutral background (plans/74), as a color-sensitive collection does (plans/71).
  const doc = readsAsDocument(e);
  useEffect(() => (doc ? holdNeutralPage() : undefined), [doc]);
  useEmbedContext(thingView({ id: e.id, name: e.title ?? typeMeta(e).label }, tab ?? "details"));
  return (
    <main className={`page entity-page ${drawsMap(e) ? "max-w-6xl" : "max-w-3xl"}${readsAsDocument(e) ? " doc" : ""}`}>
      <EntityDetail entity={e} marks={marks} friends={friends} editable={collections.filter((c) => c.role === "admin" || c.role === "edit")} signedIn={signedIn} frameHeight={420} shareUrl={share?.standalone} shareIn={share?.collections} level={1} facts={<a className="link" href={linkExport}>ephemeral link</a>} />
    </main>
  );
}
