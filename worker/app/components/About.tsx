import { Link } from "react-router";
import { Gallery } from "./Gallery";

// The about page (plans/11): what signed-out visitors see at /, and what
// /about always shows. It takes the signed-in Gallery's form: the endless
// field of kinds behind the page, fogging under the band and the column,
// with every kind at full color, and the pitch set in the 280-pixel column
// at the column's own sizes. On a phone the text comes first and the field
// follows as a strip.

const STEPS: [string, string][] = [
  ["Collect", "Anything, from anywhere. Your agent fills in the details."],
  ["Curate", "Arrange it and say why it matters."],
  ["Share", "With anyone, privately or by link."],
  ["Save", "Open source. Export everything, anytime."],
];

export function About({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <main className="page about-page">
      <aside className="about-aside">
        <h1 className="title-serif text-[44px] leading-[1.02] tracking-[-0.01em]" aria-label="collect anything.">collect<br />any<br />thing<span className="text-primary">.</span></h1>
        <p className="mt-3 text-[16px] leading-[22px] font-medium">curate it together, with friends and agents.</p>
        <dl className="mt-6 flex flex-col gap-4">
          {STEPS.map(([k, v]) => (
            <div key={k}>
              <dt className="kind accent">{k}</dt>
              <dd className="mt-1 text-[14px] leading-[20px] muted">{v}</dd>
            </div>
          ))}
        </dl>
        {/* The one action, at the foot of the column on desktop. */}
        <p className="mt-8 expanded:mt-auto expanded:pt-6">
          {signedIn ? (
            <Link to="/" className="btn btn-filled">Go to your gallery</Link>
          ) : (
            <Link to="/login" className="btn btn-filled">Start collecting</Link>
          )}
        </p>
      </aside>
      <Gallery kinds={[]} variant="about" caption="" />
    </main>
  );
}
