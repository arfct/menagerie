// The name, set in Libre Baskerville Italic with a green full stop (brand
// round 3). The mark is the italic m and the same full stop, set as type
// until a drawn join replaces it; public/favicon.svg carries it as outlines.

export function Wordmark({ size = 22, className = "" }: { size?: number; className?: string }) {
  return (
    // The i is dotless (U+0131), so the green full stop is the name's only dot.
    <span className={`wordmark ${className}`} style={{ fontSize: size }} role="img" aria-label="menagerie">menager&#x131;e<span className="stop">.</span></span>
  );
}

export function Mark({ size = 26, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`wordmark ${className}`} style={{ fontSize: size }} aria-hidden="true">m<span className="stop">.</span></span>
  );
}
