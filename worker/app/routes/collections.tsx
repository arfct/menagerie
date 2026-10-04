import { redirect } from "react-router";
import type { Route } from "./+types/collections";
import { CollectionCard } from "../components/Cards";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/PageHeader";
import { apiCall } from "../lib/api.server";
import { plural } from "../lib/format";
import type { CollectionSummary } from "../lib/types";
import { Link } from "react-router";
import { useRoot } from "../root";

// Collections (plans/11): a person's collections as square covers, then the
// ones shared with them and the ones they follow. The phone menu loads this
// route's data to list the person's collections by title.

export function meta() {
  return [{ title: "Collections · Menagerie" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = await apiCall<{ id: string }>(context, request, "/me");
  if (!me.ok) throw redirect("/login?next=/collections");
  const [mine, shared, followed] = await Promise.all([
    apiCall<{ items: CollectionSummary[] }>(context, request, "/collections"),
    apiCall<{ items: CollectionSummary[] }>(context, request, "/collections?shared=true"),
    apiCall<{ items: CollectionSummary[] }>(context, request, "/collections?followed=true"),
  ]);
  const own = (mine.ok ? mine.data.items : []).filter((c) => c.owner.id === me.data.id && c.kind !== "saved");
  return { signedIn: true, own, shared: shared.ok ? shared.data.items : [], followed: followed.ok ? followed.data.items : [] };
}

export default function Collections({ loaderData }: Route.ComponentProps) {
  const root = useRoot();
  const me = root?.me ?? null;
  const { own, shared, followed } = loaderData;
  const things = own.reduce((n, c) => n + c.item_count, 0);
  return (
    <main className="page">
      <h1 className="sr-only">Collections</h1>
      <PageHeader
        caption={<>{plural(own.length, "collection")}<br />{[`${plural(things, "thing")} in all`, shared.length ? `${shared.length} shared with you` : null, followed.length ? `${followed.length} followed` : null].filter(Boolean).join(", ")}</>}
        actions={<Link to="/new" className="band-action" aria-label="New collection" title="New collection" viewTransition><Icon name="add" /></Link>}
      />
      {own.length === 0 ? (
        <div className="flex flex-col items-start gap-3 pt-12">
          <p className="body-large">No collections yet.</p>
          <div className="flex gap-2"><Link to="/new" className="btn btn-filled">New collection</Link><Link to="/add" className="btn btn-outlined">Save something</Link></div>
        </div>
      ) : (
        <ul className="grid-cards grid-columns">{own.map((c) => <li key={c.id}><CollectionCard c={c} viewerId={me?.id} /></li>)}</ul>
      )}
      {shared.length > 0 && (
        <section className="mt-12">
          <h2 className="kind mb-4">Shared with you</h2>
          <ul className="grid-cards grid-columns">{shared.map((c) => <li key={c.id}><CollectionCard c={c} viewerId={me?.id} /></li>)}</ul>
        </section>
      )}
      {followed.length > 0 && (
        <section className="mt-12">
          <h2 className="kind mb-4">Following</h2>
          <ul className="grid-cards grid-columns">{followed.map((c) => <li key={c.id}><CollectionCard c={c} viewerId={me?.id} /></li>)}</ul>
        </section>
      )}
    </main>
  );
}
