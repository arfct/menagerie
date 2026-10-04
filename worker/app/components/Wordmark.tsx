// The name, set in Libre Baskerville Italic with a green full stop (brand
// round 3). The mark is the italic m and the same full stop, set as type
// until a drawn join replaces it; public/favicon.svg carries it as outlines.

export function Wordmark({ size = 22, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`wordmark ${className}`} style={{ fontSize: size }}>menagerie<span className="stop">.</span></span>
  );
}

export function Mark({ size = 26, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`wordmark ${className}`} style={{ fontSize: size }} aria-hidden="true">m<span className="stop">.</span></span>
  );
}
