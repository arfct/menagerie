import { Link } from "react-router";
import type { Route } from "./+types/home";
import { apiCall } from "../lib/api.server";
import type { Collection, CollectionSummary } from "../lib/types";
import { timeAgo } from "../lib/format";

export function meta(_: Route.MetaArgs) {
  return [{ title: "Collections" }, { name: "description", content: "Keep things, make lists, share them." }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = await apiCall(context, request, "/me");
  if (!me.ok) return { signedIn: false as const };
  const [mine, followed, saved] = await Promise.all([
    apiCall<{ items: CollectionSummary[] }>(context, request, "/collections"),
    apiCall<{ items: CollectionSummary[] }>(context, request, "/collections?followed=true"),
    apiCall<Collection>(context, request, "/me/saved"),
  ]);
  return { signedIn: true as const, mine: mine.ok ? mine.data.items : [], followed: followed.ok ? followed.data.items : [], savedCount: saved.ok ? saved.data.item_count : 0 };
}

function CollectionCard({ c }: { c: CollectionSummary }) {
  return (
    <li className="card p-3">
      <Link to={`/c/${c.id}`} className="font-medium no-underline hover:underline">{c.title}</Link>
      <div className="mt-1 flex flex-wrap gap-2 text-xs muted">
        <span>{c.item_count} {c.item_count === 1 ? "item" : "items"}</span>
        <span>·</span>
        <span>{c.visibility}</span>
        {c.kind !== "list" && <><span>·</span><span>{c.kind}</span></>}
        <span>·</span>
        <span>updated {timeAgo(c.updated_at)}</span>
      </div>
      {c.description && <p className="mt-1 text-sm">{c.description}</p>}
    </li>
  );
}

export default function Home({ loaderData }: Route.ComponentProps) {
  if (!loaderData.signedIn) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12">
        <h1 className="text-3xl font-semibold">Keep things, make lists, share them.</h1>
        <p className="mt-3 text-lg muted">
          Places, recipes, palettes, setups: stored once, collected into lists, shared with the people you choose, and always yours to export.
          Your assistant can connect too.
        </p>
        <p className="mt-6 flex gap-3">
          <Link to="/login" className="btn btn-primary no-underline">Sign in</Link>
          <a href="https://github.com/arfct/brooklyn" className="btn no-underline">Source</a>
        </p>
        <p className="mt-10 text-sm muted">A project of the Artifact Creative Foundation. No ads, no feed algorithm, no lock-in.</p>
      </main>
    );
  }
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-6">
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h1 className="text-xl font-semibold">Your lists</h1>
          <Link to="/new" className="btn btn-sm no-underline">New list</Link>
        </div>
        {loaderData.mine.length === 0 ? (
          <p className="muted text-sm">No lists yet. <Link to="/new">Make one</Link>, or <Link to="/saved">save something</Link> first.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">{loaderData.mine.map((c) => <CollectionCard key={c.id} c={c} />)}</ul>
        )}
      </section>
      <section>
        <h2 className="mb-3 text-lg font-semibold">Saved</h2>
        <p className="text-sm muted"><Link to="/saved">{loaderData.savedCount} saved {loaderData.savedCount === 1 ? "thing" : "things"}</Link></p>
      </section>
      {loaderData.followed.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Following</h2>
          <ul className="grid gap-3 sm:grid-cols-2">{loaderData.followed.map((c) => <CollectionCard key={c.id} c={c} />)}</ul>
        </section>
      )}
    </main>
  );
}
