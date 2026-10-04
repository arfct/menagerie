import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/home";
import { CollectionCard } from "../components/Cards";
import { Icon } from "../components/Icon";
import { LegalFooter } from "../components/LegalPage";
import { apiCall } from "../lib/api.server";
import type { LabelPlacement } from "../lib/gallery/scene";
import type { Collection, CollectionSummary } from "../lib/types";
import { useRoot } from "../root";

// Signed in: the library, a grid of collection cards with mosaic covers
// (plans/09, Library). Logged out: plan 05's homepage, one line, the type
// gallery as a herbarium sheet, one sign-in action (brand round 3).

export function meta(_: Route.MetaArgs) {
  return [{ title: "Menagerie" }, { name: "description", content: "Collect things, make lists, share them." }];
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
          <div className="flex flex-col items-start gap-3 pt-16">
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
      <div className="grid gap-10 pt-4 sm:pt-8 expanded:grid-cols-[minmax(0,420px)_minmax(0,1fr)] large:grid-cols-[460px_minmax(0,1fr)] expanded:gap-14">
        <div className="flex flex-col gap-5 expanded:pt-12">
          <h1 className="text-[40px] leading-[44px] font-semibold tracking-[-0.02em] sm:text-[60px] sm:leading-[64px]">collect things, make lists, share them.</h1>
          <p className="text-[18px] leading-[28px] muted sm:text-[20px] sm:leading-[30px]">Every place, recipe, and palette is kept once and labeled as what it is. Your note sits beside it, in your words, for the people you choose.</p>
          <p className="mt-1 flex gap-3"><Link to="/login" className="btn btn-filled">Sign in</Link></p>
          <p className="body-medium muted mt-auto pt-6">Open source and non-commercial. No ads, no feed.</p>
        </div>
        {/* The gallery as Sheet No. 1: the specimen, a note in the margin, and a label set as type. */}
        <div className="relative h-[62vh] min-h-[420px] overflow-hidden paper rounded-[4px] shadow-[0_1px_2px_rgba(35,36,31,0.1),0_18px_50px_rgba(35,36,31,0.09)]">
          <div ref={containerRef} className="absolute inset-0" />
          {labels.filter((l) => l.visible && l.hovered).map((l) => (
            <div key={l.key} className="pointer-events-none absolute whitespace-nowrap" style={{ left: l.x, top: l.y, transform: "translate(-50%, -100%)" }}>
              <span className="label-medium inline-block rounded-full px-2 py-0.5" style={{ background: "#1c1917", color: "#faf9f5" }}>{l.label}</span>
            </div>
          ))}
          <p className="kind pointer-events-none absolute left-6 top-5 sm:left-8 sm:top-7">Sheet No. 1</p>
          <p className="margin-note pointer-events-none absolute bottom-10 left-9 hidden w-[260px] text-[22px] leading-[30px] large:block">Start with a place you’d send a friend to.</p>
          <div className="pointer-events-none absolute bottom-5 right-6 flex flex-col items-end gap-1 text-right sm:bottom-8 sm:right-9">
            <p className="kind accent">Twenty kinds of thing</p>
            <p className="text-[20px] font-semibold sm:text-[24px]">Four ready today</p>
            <p className="body-medium muted">Place · recipe · palette · product</p>
          </div>
        </div>
      </div>
      <LegalFooter />
    </main>
  );
}
