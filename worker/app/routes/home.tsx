import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/home";
import { CollectionCard } from "../components/Cards";
import { Icon } from "../components/Icon";
import { apiCall } from "../lib/api.server";
import type { LabelPlacement } from "../lib/gallery/scene";
import type { Collection, CollectionSummary } from "../lib/types";
import { useRoot } from "../root";

// Signed in: the library, a grid of collection cards with mosaic covers
// (plans/09, Library). Logged out: plan 05's homepage, one line, the type
// gallery, one sign-in action.

export function meta(_: Route.MetaArgs) {
  return [{ title: "Collections" }, { name: "description", content: "Keep things, make lists, share them." }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = await apiCall(context, request, "/me");
  if (!me.ok) return { signedIn: false as const };
  const [mine, shared, followed, saved] = await Promise.all([
    apiCall<{ items: CollectionSummary[] }>(context, request, "/collections"),
    apiCall<{ items: CollectionSummary[] }>(context, request, "/collections?shared=true"),
    apiCall<{ items: CollectionSummary[] }>(context, request, "/collections?followed=true"),
    apiCall<Collection>(context, request, "/me/saved"),
  ]);
  const savedSummary = saved.ok ? ({ ...saved.data, items: undefined } as unknown as CollectionSummary) : null;
  return { signedIn: true as const, mine: mine.ok ? mine.data.items : [], shared: shared.ok ? shared.data.items : [], followed: followed.ok ? followed.data.items : [], saved: savedSummary };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const root = useRoot();
  if (!loaderData.signedIn) return <LoggedOut />;
  const me = root?.me ?? null;
  const { mine, shared, followed, saved } = loaderData;
  const own = mine.filter((c) => c.owner.id === me?.id);
  return (
    <main className="page mx-auto max-w-[1440px]">
      <div className="page-header">
        <h1 className="headline-medium">Library</h1>
        <Link to="/new" className="btn btn-tonal" viewTransition><Icon name="add" />New list</Link>
      </div>
      <section className="mt-6">
        {own.length === 0 && !saved?.item_count ? (
          <div className="flex flex-col items-center gap-3 pt-24 text-center">
            <Icon name="bookmarks" className="!h-12 !w-12 muted" />
            <p className="body-large">No lists yet.</p>
            <div className="flex gap-2"><Link to="/new" className="btn btn-filled">New list</Link><Link to="/add" className="btn btn-outlined">Save something</Link></div>
          </div>
        ) : (
          <ul className="grid-cards">
            {saved && saved.item_count > 0 && <li><CollectionCard c={saved} viewerId={me?.id} /></li>}
            {own.map((c) => <li key={c.id}><CollectionCard c={c} viewerId={me?.id} /></li>)}
          </ul>
        )}
      </section>
      {shared.length > 0 && (
        <section className="mt-8">
          <h2 className="title-medium mb-3">Shared with you</h2>
          <ul className="grid-cards">{shared.map((c) => <li key={c.id}><CollectionCard c={c} viewerId={me?.id} /></li>)}</ul>
        </section>
      )}
      {followed.length > 0 && (
        <section className="mt-8">
          <h2 className="title-medium mb-3">Following</h2>
          <ul className="grid-cards">{followed.map((c) => <li key={c.id}><CollectionCard c={c} viewerId={me?.id} /></li>)}</ul>
        </section>
      )}
    </main>
  );
}

function LoggedOut() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [labels, setLabels] = useState<LabelPlacement[]>([]);
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let handle: { dispose(): void } | undefined;
    import("../lib/gallery/scene").then(({ createGallery }) => {
      if (cancelled || !container) return;
      handle = createGallery(container, setLabels);
    });
    return () => {
      cancelled = true;
      handle?.dispose();
    };
  }, []);
  return (
    <main className="page mx-auto max-w-[1440px]">
      <h1 className="headline-large mx-auto max-w-2xl pt-8 text-center">Keep things, make lists, share them.</h1>
      <p className="body-large muted mx-auto mt-3 max-w-xl text-center">Places, recipes, palettes, and setups, stored once as what they are, collected into lists, and shared with the people you choose.</p>
      <div className="relative mx-auto mt-8 h-[52vh] min-h-[320px] w-full max-w-5xl overflow-hidden rounded-xl" style={{ background: "#eceee4", color: "#23241f" }}>
        <div ref={containerRef} className="absolute inset-0" />
        {labels.filter((l) => l.visible && l.hovered).map((l) => (
          <div key={l.key} className="pointer-events-none absolute whitespace-nowrap" style={{ left: l.x, top: l.y, transform: "translate(-50%, -100%)" }}>
            <span className="label-medium inline-block rounded-full px-2 py-0.5" style={{ background: "#1c1917", color: "#faf9f5" }}>{l.label}</span>
          </div>
        ))}
      </div>
      <p className="mt-8 flex justify-center gap-3">
        <Link to="/login" className="btn btn-filled">Sign in</Link>
        <a href="https://github.com/arfct/brooklyn" className="btn btn-text">Source</a>
      </p>
      <p className="body-small muted mt-10 text-center">A project of the Artifact Creative Foundation. No ads, no feed algorithm, no lock-in.</p>
    </main>
  );
}
