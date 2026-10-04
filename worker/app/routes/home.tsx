import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/home";
import { Gallery, type KindCount } from "../components/Gallery";
import { Icon } from "../components/Icon";
import { LegalFooter } from "../components/LegalPage";
import { apiCall } from "../lib/api.server";
import { surfaceColor } from "../lib/theme";

// Signed in: the Gallery, the landing page (plans/11). Signed out: the
// homepage, "collect anything," with the gallery as Sheet No. 1.

export function meta(_: Route.MetaArgs) {
  return [{ title: "Menagerie" }, { name: "description", content: "Collect anything. Curate it together, with friends and agents." }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const kinds = await apiCall<{ kinds: KindCount[] }>(context, request, "/me/kinds");
  if (kinds.status === 401) return { signedIn: false as const };
  return { signedIn: true as const, kinds: kinds.ok ? kinds.data.kinds : [] };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  if (!loaderData.signedIn) return <LoggedOut />;
  return (
    <main className="page">
      <h1 className="sr-only">Gallery</h1>
      <Gallery kinds={loaderData.kinds} />
    </main>
  );
}

const STEPS: [string, string][] = [
  ["Collect", "Save anything from anywhere. Your agent can fill in the details."],
  ["Curate", "Arrange it and say why it matters. Friends can add notes."],
  ["Share", "Share with anyone, privately or with a link."],
  ["Save", "Open source and non-commercial. Export everything, whenever you like."],
];

function LoggedOut() {
  const containerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let handle: { dispose(): void } | undefined;
    import("../lib/gallery/scene").then(({ createGallery }) => {
      if (cancelled || !container) return;
      handle = createGallery(container, () => {}, { background: surfaceColor() });
    });
    return () => {
      cancelled = true;
      handle?.dispose();
    };
  }, []);
  return (
    <main className="page">
      <div className="grid gap-10 expanded:grid-cols-[minmax(0,440px)_minmax(0,1fr)] expanded:gap-14 large:grid-cols-[480px_minmax(0,1fr)]">
        <div className="flex flex-col expanded:pt-12">
          <h1 className="title-serif text-[46px] leading-[1.04] tracking-[-0.01em] compact:text-[64px] large:text-[76px]">collect anything<span className="text-primary">.</span></h1>
          <p className="mt-4 text-[18px] leading-[26px] font-medium compact:text-[22px] compact:leading-[30px]">curate it together, with friends and agents.</p>
          <dl className="mt-7">
            {STEPS.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[76px_minmax(0,1fr)] items-baseline border-t border-outline-variant py-3 compact:grid-cols-[88px_minmax(0,1fr)]">
                <dt className="kind accent">{k}</dt>
                <dd className="body-large muted">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-6 flex items-center gap-3">
            <Participants />
            <p className="body-medium muted">Priya, Kate, Sam, and Priya’s agent</p>
          </div>
          <p className="mt-8"><Link to="/login" className="btn btn-filled !h-12 !px-7 text-[16px]">Start collecting</Link></p>
        </div>
        {/* The gallery as Sheet No. 1 on the open page: the specimens, two signed notes in the margin, and a label set as type. */}
        <div className="relative h-[60vh] min-h-[440px] overflow-hidden expanded:h-[calc(100vh-var(--band-h)-72px)]">
          <div ref={containerRef} className="absolute inset-x-0 bottom-0 top-16" />
          <p className="kind pointer-events-none absolute left-0 top-6">Sheet No. 1</p>
          <Note className="right-0 top-6 hidden w-[250px] compact:block" who="Kate" face={<Face letter="K" tone="warm" size={22} />}>The ramen place on Olive, not the one on Pike.</Note>
          <Note className="bottom-6 left-0 hidden w-[280px] large:block" who="Priya’s agent" face={<AgentFace size={22} />}>Found the bake times and a version in grams.</Note>
          <div className="pointer-events-none absolute bottom-6 right-0 flex flex-col items-end gap-1 text-right">
            <p className="kind accent">Twenty kinds of thing</p>
            <p className="title-serif text-[22px] leading-tight compact:text-[26px]">Four ready today</p>
            <p className="body-medium muted">Place · recipe · palette · product</p>
          </div>
        </div>
      </div>
      <LegalFooter />
    </main>
  );
}

function Note({ className, who, face, children }: { className: string; who: string; face: ReactNode; children: ReactNode }) {
  return (
    <div className={`pointer-events-none absolute ${className}`}>
      <p className="margin-note text-[19px] leading-[25px]">{children}</p>
      <p className="mt-2 flex items-center gap-2 body-small muted">{face}{who}</p>
    </div>
  );
}

function Face({ letter, tone, size = 36 }: { letter: string; tone: "green" | "warm" | "cool"; size?: number }) {
  const tones = { green: "bg-secondary-container text-on-secondary-container", warm: "bg-[#f3dccf] text-[#7a3b1d]", cool: "bg-tertiary-container text-on-tertiary-container" };
  return <span className={`inline-grid flex-none place-items-center rounded-full font-semibold ${tones[tone]}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }} aria-hidden>{letter}</span>;
}

function AgentFace({ size = 36 }: { size?: number }) {
  return (
    <span className="inline-grid flex-none place-items-center rounded-full bg-on-surface text-surface" style={{ width: size, height: size }} aria-hidden>
      <Icon name="agent" className="!h-[66%] !w-[66%]" />
    </span>
  );
}

/** People and an agent, named: everyone takes part. */
function Participants() {
  const faces = [<Face key="p" letter="P" tone="green" />, <Face key="k" letter="K" tone="warm" />, <Face key="s" letter="S" tone="cool" />, <AgentFace key="a" />];
  return (
    <span className="inline-flex items-center">
      {faces.map((f, i) => <span key={i} className="rounded-full ring-2 ring-surface" style={{ marginLeft: i ? -8 : 0 }}>{f}</span>)}
    </span>
  );
}
