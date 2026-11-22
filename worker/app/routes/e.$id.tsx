import { createFileRoute, redirect } from "@tanstack/react-router";
import { EntityDetail, provenanceOf } from "../components/EntityDetail";
import { Icon } from "../components/Icon";
import { drawsMap } from "../components/Renderer";
import { thingView, useEmbedContext } from "../lib/embedContext";
import { entityHead } from "../lib/meta";
import { entityQuery } from "../lib/queries";
import { typeMeta } from "../lib/types";
import { canonicalThingPath, entityPath, idOfSegment } from "../lib/urls";

// An entity on its own (plans/10, URLs) at /e/{title-slug}-{id} (plans/68):
// the bare id and any older slug redirect to that form. The same content as the dialog,
// with provenance and the friends' marks. Marks and add-to-list post from
// EntityDetail. A public record is shared from here, by this address
// (plans/69): its Share button sends it, signed in or out.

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
  const { entity: e, marks, friends, collections, signedIn, linkExport, origin } = Route.useLoaderData();
  const { tab } = Route.useSearch();
  useEmbedContext(thingView({ id: e.id, name: e.title ?? typeMeta(e).label }, tab ?? "details"));
  return (
    <main className={`page ${drawsMap(e) ? "max-w-6xl" : "max-w-3xl"}`}>
      <header className="page-header">
        <div className="flex items-center gap-3">
          <Icon name={typeMeta(e).icon} className="muted" />
          <div>
            <h1 className="headline-medium">{e.title ?? typeMeta(e).label}</h1>
            <p className="label-medium muted">{provenanceOf(e)}</p>
          </div>
        </div>
      </header>
      <div className="mt-6">
        <EntityDetail entity={e} marks={marks} friends={friends} editable={collections.filter((c) => c.role === "admin" || c.role === "edit")} signedIn={signedIn} frameHeight={420} shareUrl={`${origin}${entityPath(e)}`} />
      </div>
      <p className="label-medium muted mt-8">{e.size} bytes · {e.media_type}{e.subtype ? `; ${e.subtype}` : ""} · sha256 {e.content_hash.slice(0, 12)}… · <a className="link" href={linkExport}>ephemeral link</a></p>
    </main>
  );
}
