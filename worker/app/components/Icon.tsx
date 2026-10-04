import type { IconName } from "../lib/types";
import { PATHS, VIEW_BOX } from "./icons.generated";

// Material Symbols Outlined, as inline SVG path data pulled by
// scripts/material-symbols.mjs, so no icon font ships and only the glyphs
// the interface names are bundled (plans/09, Components).
export function Icon({ name, className = "", title }: { name: IconName; className?: string; title?: string }) {
  return (
    <svg className={`icon ${className}`} viewBox={VIEW_BOX} aria-hidden={title ? undefined : true} role={title ? "img" : undefined}>
      {title && <title>{title}</title>}
      <path d={PATHS[name]} />
    </svg>
  );
}
