import { Link } from "react-router";
import { Gallery } from "./Gallery";

// The about page (plans/11): what signed-out visitors see at /, and what
// /about always shows. It takes the signed-in Gallery's form: the endless
// field of kinds behind the page, fogging under the band and the column,
// with every kind at full color, and the pitch set in the 280-pixel column
// at the column's own sizes. On a phone the text comes first and the field
// follows as a strip.

const STEPS: [string, string][] = [
  ["Collect", "Anything, from anywhere. Your agent can fill in the details."],
  ["Curate", "Say why it matters to you."],
  ["Share", "With anyone, privately or by link."],
  ["Save", "Open source. Export everything, anytime."],
];

export function About({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <main className="page about-page">
      <aside className="about-aside">
        <h1 className="title-serif text-[44px] leading-[0.94] tracking-[-0.01em] text-primary" aria-label="collect anything.">collect<br />any<br />th&#x131;ng.</h1>
        <p className="mt-4 text-[16px] leading-[22px] font-medium">curate together,<br />with friends<br />and agents.</p>
        {/* The steps and the action sit together at the foot of the column on desktop, at least 40 pixels below the line above. */}
        <dl className="mt-6 flex flex-col gap-4 expanded:mt-auto expanded:pt-10">
          {STEPS.map(([k, v]) => (
            <div key={k}>
              <dt className="kind accent">{k}</dt>
              <dd className="mt-1 text-[14px] leading-[20px] muted">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-8">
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
