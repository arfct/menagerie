import { Link } from "react-router";
import { Gallery } from "./Gallery";

// The about page (plans/11): what signed-out visitors see at /, and what
// /about always shows. It takes the signed-in Gallery's form: the endless
// field of types behind the page, fogging under the band and the column,
// with every type at full color, and the pitch set in the 280-pixel column
// at the column's own sizes. On a phone the text comes first and the field
// follows as a strip.

const STEPS: [string, string][] = [
  ["Collect", "Anything, from anywhere. Your agent can fill in the details."],
  ["Curate", "Show why it matters to you."],
  ["Share", "With anyone, privately or by link."],
  ["Save", "Open source. Export everything, anytime."],
];

export function About({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <main className="page about-page">
      <aside className="about-aside">
        {/* On a phone the headline and the line beside it share a row; on desktop they stack in the column. */}
        <div className="grid grid-cols-2 items-end gap-4 expanded:block">
          <h1 className="title-serif text-[44px] leading-[0.94] tracking-[-0.01em] text-primary" aria-label="collect anything.">collect<br />any<br />th&#x131;ng.</h1>
          <p className="text-[16px] leading-[22px] font-medium expanded:mt-4">curate together,<br />with your friends<br />and agents.</p>
        </div>
        {/* The steps and the action sit together at the foot of the column on desktop, at least 40 pixels below the line above. */}
        <dl className="mt-8 grid grid-cols-2 gap-x-4 gap-y-5 expanded:mt-auto expanded:flex expanded:flex-col expanded:gap-4 expanded:pt-10">
          {STEPS.map(([k, v]) => (
            <div key={k}>
              <dt className="type-label accent">{k}</dt>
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
      <Gallery types={[]} variant="about" caption="" />
    </main>
  );
}
