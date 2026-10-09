import { useState, type ReactNode } from "react";
import type { Display, IconName } from "../lib/types";
import { Icon } from "./Icon";

// How a collection shows (plans/20), as rows in a popover: the view, the
// order, what cards show, where pictures sit, frames, captions. Each row
// names its value; opening a row offers the others, and choosing one changes
// the page at once and lasts for the visit. The owner can keep the current
// choices as the collection's own. The Collections page uses the same rows
// for its order alone, kept as the person's own.

export type ViewName = "list" | "grid" | "many" | "ranked" | "stack";

export interface ViewChoice { value: ViewName; label: string; icon?: IconName }

const PREVIEWS: [Display["preview"], string][] = [["image", "Pictures"], ["text", "Names as type"], ["icon", "Icons"], ["none", "Nothing"]];
const ALIGNS: [Display["align"], string][] = [["center", "Centered"], ["top-left", "Top left"]];
const FRAMES: [string, string][] = [["on", "On"], ["off", "Off"]];
const CAPTIONS: [Display["caption"], string][] = [["start", "Left"], ["center", "Centered"]];
const RATIOS: [Display["ratio"], string][] = [["1 / 1", "Square"], ["4 / 5", "Portrait"], ["3 / 2", "Landscape"]];

export interface SortChoice<T extends string> { value: T; options: [T, string][]; onSort: (v: T) => void }

export function ViewSettings<S extends string>({ view, views, onView, sort, display, onDisplay, canSave, onSave, saved, savedLabel = "Saved as this collection's default", onReset, resetLabel = "Type's defaults" }: {
  view?: ViewName;
  views?: ViewChoice[];
  onView?: (v: ViewName) => void;
  sort?: SortChoice<S>;
  display?: Display;
  onDisplay?: (patch: Partial<Display>) => void;
  canSave: boolean;
  onSave: () => void;
  saved: boolean;
  savedLabel?: string;
  onReset: () => void;
  resetLabel?: string;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const row = (key: string, name: string, value: ReactNode, options: ReactNode) => (
    <div className="settings-row-group">
      <button type="button" className="settings-row" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>
        <span>{name}</span>
        <span className="settings-value">{value}<Icon name="down" className={open === key ? "rotate-180" : ""} /></span>
      </button>
      {open === key && <div className="settings-options">{options}</div>}
    </div>
  );
  const choice = <T extends string>(current: T, options: [T, string, IconName?][], pick: (v: T) => void) =>
    options.map(([v, l, icon]) => (
      <button key={v} type="button" className="settings-option" aria-pressed={current === v} onClick={() => { pick(v); setOpen(null); }}>{icon && <Icon name={icon} />}{l}</button>
    ));
  const cards = view === "grid";
  const current = views?.find((v) => v.value === view);
  return (
    <div className="settings-rows">
      {view && views && onView && row("view", "View", <>{current?.icon && <Icon name={current.icon} />}{current?.label ?? view}</>, choice(view, views.map((v) => [v.value, v.label, v.icon] as [ViewName, string, IconName?]), onView))}
      {sort && row("sort", "Sort", sort.options.find((o) => o[0] === sort.value)?.[1] ?? "", choice(sort.value, sort.options, sort.onSort))}
      {display && onDisplay && (
        <>
          {row("preview", "Cards show", PREVIEWS.find((p) => p[0] === display.preview)?.[1] ?? "", choice(display.preview, PREVIEWS, (preview) => onDisplay({ preview })))}
          {cards && display.preview !== "none" && row("ratio", "Shape", RATIOS.find((r) => r[0] === display.ratio)?.[1] ?? "", choice(display.ratio, RATIOS, (ratio) => onDisplay({ ratio })))}
          {cards && display.preview === "image" && row("align", "Pictures sit", ALIGNS.find((a) => a[0] === display.align)?.[1] ?? "", choice(display.align, ALIGNS, (align) => onDisplay({ align })))}
          {cards && display.preview !== "none" && row("frame", "Frames", display.frame ? "On" : "Off", choice(display.frame ? "on" : "off", FRAMES, (f) => onDisplay({ frame: f === "on" })))}
          {cards && row("caption", "Captions", CAPTIONS.find((c) => c[0] === display.caption)?.[1] ?? "", choice(display.caption, CAPTIONS, (caption) => onDisplay({ caption })))}
        </>
      )}
      <div className="settings-actions">
        <button type="button" className="settings-row" onClick={onReset}><span>{resetLabel}</span><span className="settings-value">Use</span></button>
        {canSave && (
          <button type="button" className="settings-row" onClick={onSave} disabled={saved}><span>{saved ? savedLabel : "Save as default"}</span>{!saved && <span className="settings-value"><Icon name="check" /></span>}</button>
        )}
      </div>
    </div>
  );
}
