import { redirect } from "react-router";
import type { Route } from "./+types/collections";
import { CollectionCard } from "../components/Cards";
import { PageActions } from "../components/PageActions";
import { PageHeader } from "../components/PageHeader";
import { TypeTile } from "../components/Cover";
import { apiCall } from "../lib/api.server";
import { cached } from "../lib/cache";
import { plural } from "../lib/format";
import { typeKey, typeMeta, type CollectionSummary } from "../lib/types";
import { Link } from "react-router";
import { useRoot } from "../root";

// Collections (plans/11): a person's collections as square covers, then the
// ones shared with them and the ones they follow. The phone menu loads this
// route's data to list the person's collections by title.

export function meta() {
  return [{ title: "Collections · Menagerie" }];
}

export async function clientLoader({ request, serverLoader }: Route.ClientLoaderArgs) {
  return cached("collections", request, serverLoader);
}
// During hydration serverLoader hands back the server-rendered data without a request, which seeds the memory.
clientLoader.hydrate = true as const;

export async function loader({ request, context }: Route.LoaderArgs) {
  // One parallel round; signed out, every call is a 401 and the page sends you to sign in.
  const [me, mine, shared, followed, saved] = await Promise.all([
    apiCall<{ id: string }>(context, request, "/me"),
    apiCall<{ items: CollectionSummary[] }>(context, request, "/collections"),
    apiCall<{ items: CollectionSummary[] }>(context, request, "/collections?shared=true"),
    apiCall<{ items: CollectionSummary[] }>(context, request, "/collections?followed=true"),
    apiCall<CollectionSummary>(context, request, "/me/saved?limit=0"),
  ]);
  if (!me.ok) throw redirect("/login?next=/collections");
  const own = (mine.ok ? mine.data.items : []).filter((c) => c.owner.id === me.data.id && c.kind !== "saved");
  // Saved's types are synthetic collections (plans/15): one card per type, opening the chip's view.
  const savedTypes = saved.ok ? saved.data.types : [];
  return { signedIn: true, own, shared: shared.ok ? shared.data.items : [], followed: followed.ok ? followed.data.items : [], savedTypes };
}

export default function Collections({ loaderData }: Route.ComponentProps) {
  const root = useRoot();
  const me = root?.me ?? null;
  const { own, shared, followed, savedTypes } = loaderData;
  const things = own.reduce((n, c) => n + c.item_count, 0);
  return (
    <main className="page">
      <h1 className="sr-only">Collections</h1>
      <PageHeader
        caption={<>{plural(own.length, "collection")}<br />{[`${plural(things, "thing")} in all`, shared.length ? `${shared.length} shared with you` : null, followed.length ? `${followed.length} followed` : null].filter(Boolean).join(", ")}</>}
        actions={<PageActions addTo="/new" />}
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
                  <Link to={`/saved?type=${encodeURIComponent(typeKey(t))}`} className="group block" prefetch="intent" viewTransition>
                    <div className="cover rounded-squircle-md transition-transform duration-200 group-hover:scale-[1.01]"><TypeTile entity={t} /></div>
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
