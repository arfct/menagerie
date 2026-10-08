import { createFileRoute } from "@tanstack/react-router";
import { CollectionCard } from "../components/Cards";
import { CoverMosaic, TypeTile } from "../components/Cover";
import { Icon } from "../components/Icon";
import { Menu, MenuLink } from "../components/Menu";
import { PageActions } from "../components/PageActions";
import { PageHeader } from "../components/PageHeader";
import { plural } from "../lib/format";
import { titleHead } from "../lib/meta";
import { Link } from "../lib/nav";
import { collectionsPageQuery } from "../lib/queries";
import { typeKey, typeMeta } from "../lib/types";
import { useRoot } from "../lib/session";

// Collections (plans/11): a person's collections as square covers, then the
// ones shared with them and the ones they follow. The phone menu loads this
// route's data to list the person's collections by title.

const SORTS = [
  { key: "added", label: "Date added" },
  { key: "updated", label: "Date updated" },
  { key: "name", label: "Name" },
] as const;

export const Route = createFileRoute("/collections")({
  validateSearch: (s: Record<string, unknown>) => ({ sort: SORTS.some((x) => x.key === s.sort) ? (s.sort as string) : undefined }),
  loaderDeps: ({ search }) => ({ sort: search.sort }),
  loader: ({ context, deps }) => context.queryClient.fetchQuery(collectionsPageQuery(deps.sort)),
  head: () => titleHead("Collections · Menagerie"),
  component: Collections,
});

function Collections() {
  const root = useRoot();
  const me = root.me;
  const { own, shared, followed, savedTypes, sort } = Route.useLoaderData();
  const current = SORTS.find((x) => x.key === sort) ?? SORTS[0];
  const things = own.reduce((n, c) => n + c.item_count, 0);
  return (
    <main className="page">
      <h1 className="sr-only">Collections</h1>
      <PageHeader
        caption={<>{plural(own.length, "collection")}<br />{[`${plural(things, "thing")} in all`, shared.length ? `${shared.length} shared with you` : null, followed.length ? `${followed.length} followed` : null].filter(Boolean).join(", ")}</>}
        actions={
          <PageActions addTo="/new" before={
            // The order the person's collections show in, remembered (plans/11).
            <Menu trigger={<><Icon name="filter" /><span>{current.label}</span></>} label={`Sort by ${current.label.toLowerCase()}`} triggerClassName="band-action band-sort" menuClassName="menu-choices">
              {SORTS.map((x) => <MenuLink key={x.key} icon={x.key === current.key ? "check" : undefined} to={`/collections?sort=${x.key}`}>{x.label}</MenuLink>)}
            </Menu>
          } />
        }
      />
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
