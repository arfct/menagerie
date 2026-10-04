import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/home";
import { Gallery, type KindCount } from "../components/Gallery";
import { Icon } from "../components/Icon";
import { LegalFooter } from "../components/LegalPage";
import { apiCall } from "../lib/api.server";
import { surfaceColor } from "../lib/theme";

// Signed in: the Gallery, the landing page (plans/11). Signed out: the
// homepage, "collect anything," over the same endless field of kinds.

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
    <main className="page page-top">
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
    // On desktop the field fills the window behind the page, its origin and
    // the mark centered in the space right of the text; on a phone it is a
    // strip below the text.
    const desktop = window.matchMedia("(min-width: 840px)").matches;
    const css = getComputedStyle(document.documentElement);
    import("../lib/gallery/scene").then(({ createGallery }) => {
      if (cancelled || !container) return;
      handle = createGallery(container, () => {}, {
        layout: "infinite",
        // Desktop packs the seats a quarter closer; objects keep their size.
        spacing: desktop ? 0.75 : 1,
        background: surfaceColor(),
        markColors: { ink: css.getPropertyValue("--md-on-surface").trim() || "#23241f", accent: css.getPropertyValue("--md-primary").trim() || "#1f5a3f" },
        originOffset: desktop ? { x: Math.min(300, window.innerWidth * 0.2), y: 40 } : { x: 0, y: 0 },
      });
    });
    return () => {
      cancelled = true;
      handle?.dispose();
    };
  }, []);
  return (
    <main className="page relative">
      <div className="grid gap-8 expanded:min-h-[calc(100vh-var(--band-h)-56px)] expanded:grid-cols-[minmax(0,440px)_minmax(0,1fr)] expanded:gap-14 large:grid-cols-[480px_minmax(0,1fr)]">
        <div className="relative z-10 flex flex-col expanded:pt-12">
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
          <div className="hidden grow expanded:block" />
          <div className="hidden expanded:block"><LegalFooter /></div>
        </div>
        {/* The specimens' margin: two signed notes and a label set as type, over the field on the open page. */}
        <div className="pointer-events-none relative z-10 hidden expanded:block">
          <Note className="right-0 top-2 w-[250px]" who="Kate" face={<Face letter="K" tone="warm" size={22} />}>The ramen place on Olive, not the one on Pike.</Note>
          <Note className="bottom-2 left-6 hidden w-[280px] large:block" who="Priya’s agent" face={<AgentFace size={22} />}>Found the bake times and a version in grams.</Note>
          <div className="absolute bottom-2 right-0 flex flex-col items-end gap-1 text-right">
            <p className="kind accent">Twenty kinds of thing</p>
            <p className="title-serif text-[26px] leading-tight">Four ready today</p>
            <p className="body-medium muted">Place · recipe · palette · product</p>
          </div>
        </div>
      </div>
      <div ref={containerRef} className="field-layer field-fade-home" />
      <div className="expanded:hidden">
        <Note className="!relative mt-2" who="Kate" face={<Face letter="K" tone="warm" size={22} />}>The ramen place on Olive, not the one on Pike.</Note>
        <LegalFooter />
      </div>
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
