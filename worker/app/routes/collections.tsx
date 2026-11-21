import { createFileRoute } from "@tanstack/react-router";
import { CollectionCard } from "../components/Cards";
import { CoverMosaic, TypeTile } from "../components/Cover";
import { Icon } from "../components/Icon";
import { Menu, MenuStatus } from "../components/Menu";
import { ViewSettings } from "../components/ViewSettings";
import { useAction } from "../lib/action";
import { saveCollectionsSort, type CollectionSort } from "../server/collections";
import { PageActions } from "../components/PageActions";
import { PageHeader } from "../components/PageHeader";
import { SaveAnywhere } from "../components/SaveAnywhere";
import { plural } from "../lib/format";
import { collectionsView, useEmbedContext } from "../lib/embedContext";
import { titleHead } from "../lib/meta";
import { Link } from "../lib/nav";
import { collectionsPageQuery } from "../lib/queries";
import { typeKey, typeMeta } from "../lib/types";
import { useRoot } from "../lib/session";

// Collections (plans/11): a person's collections as square covers, then the
// ones shared with them and the ones they follow. The phone menu loads this
// route's data to list the person's collections by title.

/** The orders Collections can open in, as View settings names them. */
const SORTS: [CollectionSort, string][] = [["added", "Date added"], ["updated", "Date updated"], ["name", "Name"]];

export const Route = createFileRoute("/collections")({
  validateSearch: (s: Record<string, unknown>) => ({ sort: SORTS.some(([k]) => k === s.sort) ? (s.sort as CollectionSort) : undefined }),
  loaderDeps: ({ search }) => ({ sort: search.sort }),
  loader: ({ context, deps }) => context.queryClient.fetchQuery(collectionsPageQuery(deps.sort)),
  head: () => titleHead("Collections · Menagerie"),
  component: Collections,
});

function Collections() {
  const root = useRoot();
  const me = root.me;
  const { own, shared, followed, savedTypes, sort, savedSort } = Route.useLoaderData();
  const navigate = Route.useNavigate();
  const keep = useAction(saveCollectionsSort, { scope: "collections" });
  // A choice lasts for the visit, in the address; saving keeps it as the person's own (plans/11).
  const choose = (s: CollectionSort) => void navigate({ search: { sort: s === savedSort ? undefined : s }, replace: true, resetScroll: false });
  useEmbedContext(collectionsView("Collections", [...own, ...shared, ...followed].map((c) => ({ id: c.id, name: c.title, saved: c.kind === "saved" }))));
  const things = own.reduce((n, c) => n + c.item_count, 0);
  const totals = [`${plural(things, "thing")} in all`, shared.length ? `${shared.length} shared with you` : null, followed.length ? `${followed.length} followed` : null].filter(Boolean).join(", ");
  return (
    <main className="page">
      <h1 className="sr-only">Collections</h1>
      <PageHeader
        caption={<>{plural(own.length, "collection")}<br />{totals}</>}
        brief={plural(own.length, "collection")}
        actions={
          <PageActions addTo="/new" before={
            // The same View settings as a collection's, with the order alone (plans/11).
            <Menu trigger={<Icon name="tune" />} label="View settings" triggerClassName="band-action">
              {/* What the phone's one-line caption leaves out. */}
              <MenuStatus className="unfold-640" lines={[plural(own.length, "collection"), totals]} />
              <ViewSettings
                sort={{ value: sort, options: SORTS, onSort: choose }}
                canSave
                onSave={() => void keep.submit({ sort }).then((r) => {
                  if (!r?.error) void navigate({ search: { sort: undefined }, replace: true, resetScroll: false });
                })}
                saved={sort === savedSort}
                savedLabel="Saved as your default"
                onReset={() => choose(savedSort)}
                resetLabel="Use your default"
              />
            </Menu>
          } />
        }
      />
      <SaveAnywhere className="mb-8 max-w-md" />
      {own.length === 0 ? (
        <div className="flex flex-col items-start gap-3 pt-12">
          <p className="body-large">No collections yet.</p>
          <div className="flex gap-2"><Link to="/new" className="btn btn-filled">New collection</Link><Link to="/add" className="btn btn-outlined">Save something</Link></div>
        </div>
      ) : (
        <ul className="grid-cards grid-columns">{own.map((c) => <li key={c.id}><CollectionCard c={c} viewerId={me?.id} /></li>)}</ul>
      )}
      {/* Saved's types as synthetic collections (plans/15), below the real ones, on the same columns and borderless. */}
      {savedTypes.length > 0 && (
        <section className="mt-12">
          <h2 className="type-label mb-4">Saved</h2>
          <ul className="grid-cards grid-columns">
            {savedTypes.map((t) => {
              const m = typeMeta(t);
              return (
                <li key={typeKey(t)}>
                  <Link to={`/saved?type=${encodeURIComponent(typeKey(t))}`} className="group block" viewTransition>
                    {t.previews.some((p) => p.preview_url)
                      ? <CoverMosaic previews={t.previews} className="transition-transform duration-200 group-hover:scale-[1.01]" />
                      : <div className="cover rounded-squircle-md transition-transform duration-200 group-hover:scale-[1.01]"><TypeTile entity={t} /></div>}
                    <div className="mt-2.5 min-w-0">
                      <div className="type-label truncate">{plural(t.count, m.label.toLowerCase())}</div>
                      <div className="title-serif mt-0.5 truncate text-[19px] leading-tight">{m.plural}</div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {shared.length > 0 && (
        <section className="mt-12">
          <h2 className="type-label mb-4">Shared with you</h2>
          <ul className="grid-cards grid-columns">{shared.map((c) => <li key={c.id}><CollectionCard c={c} viewerId={me?.id} /></li>)}</ul>
        </section>
      )}
      {followed.length > 0 && (
        <section className="mt-12">
          <h2 className="type-label mb-4">Following</h2>
          <ul className="grid-cards grid-columns">{followed.map((c) => <li key={c.id}><CollectionCard c={c} viewerId={me?.id} /></li>)}</ul>
        </section>
      )}
    </main>
  );
}
