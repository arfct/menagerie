import { LOGO_M, LOGO_STOP } from "../lib/logo";

// The name, set upright in Libre Baskerville with a green full stop, and the
// mark, the drawn upright "m." from brand/menagerie-logo.svg (brand round 4),
// colored by the theme so it holds in dark mode. Italic is for secondary
// type: view and collection titles. The app icon,
// brand/menagerie-icon.svg, sets the mark's glyphs on the green tile.

export function Wordmark({ size = 22, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`wordmark ${className}`} style={{ fontSize: size }}>menagerie<span className="stop">.</span></span>
  );
}


export function Mark({ size = 26, className = "" }: { size?: number; className?: string }) {
  // The glyphs fill 40 of the box's units; this height matches the italic m it replaced at the same size.
  const height = Math.round(size * 0.6);
  return (
    <svg className={`mark ${className}`} viewBox="0 0 89 40" height={height} width={Math.round((height * 89) / 40)} aria-hidden="true" focusable="false">
      <path d={LOGO_M} fill="var(--md-primary)" />
      <path d={LOGO_STOP} fill="var(--md-on-surface)" />
    </svg>
  );
}
