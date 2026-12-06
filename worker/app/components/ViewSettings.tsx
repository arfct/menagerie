import type { ReactNode } from "react";
import type { Display, IconName } from "../lib/types";
import { MenuItem, MenuRadio, MenuSeparator, Submenu } from "./Menu";

// How a collection shows (plans/20), as a menu (plans/31): one row per
// setting, its current value at the end, opening a submenu of the choices
// (a pulldown selector). Choosing one changes the page at once and lasts
// for the visit; the owner can keep the current choices as the
// collection's own. The Collections page uses the same for its order
// alone, kept as the person's own.

export type ViewName = "list" | "grid" | "many" | "ranked" | "stack";

export interface ViewChoice { value: ViewName; label: string; icon?: IconName }

const PREVIEWS: [Display["preview"], string][] = [["image", "Pictures"], ["text", "Names as type"], ["icon", "Icons"], ["none", "Nothing"]];
const ALIGNS: [Display["align"], string][] = [["center", "Centered"], ["top-left", "Top left"]];
const FRAMES: [string, string][] = [["on", "On"], ["off", "Off"]];
const CAPTIONS: [Display["caption"], string][] = [["start", "Left"], ["center", "Centered"]];
const SIZES: [Display["size"], string][] = [["small", "Small"], ["medium", "Medium"], ["large", "Large"]];
const PANES: [Display["pane"], string][] = [["side", "Beside the list"], ["top", "Above the list"]];
const SURFACES: [Display["surface"], string][] = [["tinted", "Tinted"], ["neutral", "Neutral"]];
const RATIOS: [Display["ratio"], string][] = [["1 / 1", "Square"], ["4 / 5", "Portrait"], ["3 / 2", "Landscape"], ["1.91 / 1", "Wide"], ["2 / 3", "Tall"]];

export interface SortChoice<T extends string> { value: T; options: [T, string][]; onSort: (v: T) => void }

/** A setting as a row: the label, its current value, and the choices in a submenu. */
function Setting<T extends string>({ icon, label, value, options, onChange, className }: { icon?: IconName; label: string; value: T; options: [T, string, IconName?][]; onChange: (v: T) => void; className?: string }) {
  return (
    <Submenu icon={icon} label={label} value={options.find((o) => o[0] === value)?.[1] ?? value} className={className}>
      <MenuRadio value={value} options={options.map(([v, l, i]) => ({ value: v, label: l, icon: i }))} onChange={onChange} />
    </Submenu>
  );
}

/**
 * `part` draws some of it, for a page's own menu on a phone, where the view's button has no row to itself:
 * `primary` is the view and the order, as rows of that menu (`rowClassName` goes on each); `display` is the
 * rest, for a submenu.
 */
export function ViewSettings<S extends string>({ view, views, onView, sort, display, onDisplay, canSave, onSave, saved, savedLabel = "Saved as this collection's default", onReset, resetLabel = "Use type's defaults", part = "all", rowClassName }: {
  view?: ViewName;
  views?: ViewChoice[];
  onView?: (v: ViewName) => void;
  sort?: SortChoice<S>;
  display?: Display;
  onDisplay?: (patch: Partial<Display>) => void;
  canSave: boolean;
  onSave: () => void;
  saved: boolean;
  savedLabel?: ReactNode;
  onReset: () => void;
  resetLabel?: ReactNode;
  part?: "all" | "primary" | "display";
  rowClassName?: string;
}) {
  const cards = view === "grid";
  // The many view's own label (Map, Swatches), for where it stands on a wide screen (plans/53).
  const manyLabel = views?.find((v) => v.value === "many")?.label;
  const primary = (
    <>
      {view && views && onView && <Setting icon={views.find((v) => v.value === view)?.icon ?? "grid"} label="View" value={view} options={views.map((v) => [v.value, v.label, v.icon] as [ViewName, string, IconName?])} onChange={onView} className={rowClassName} />}
      {sort && <Setting icon="filter" label="Sort" value={sort.value} options={sort.options} onChange={sort.onSort} className={rowClassName} />}
    </>
  );
  if (part === "primary") return primary;
  return (
    <>
      {part === "all" && primary}
      {display && onDisplay && (
        <>
          {view === "many" && manyLabel && <Setting icon="map" label={`${manyLabel} sits`} value={display.pane} options={PANES} onChange={(pane) => onDisplay({ pane })} />}
          <Setting icon="image" label="Cards show" value={display.preview} options={PREVIEWS} onChange={(preview) => onDisplay({ preview })} />
          {cards && <Setting label="Size" value={display.size} options={SIZES} onChange={(size) => onDisplay({ size })} />}
          {cards && display.preview !== "none" && <Setting label="Shape" value={display.ratio} options={RATIOS} onChange={(ratio) => onDisplay({ ratio })} />}
          {cards && display.preview === "image" && <Setting label="Pictures sit" value={display.align} options={ALIGNS} onChange={(align) => onDisplay({ align })} />}
          {((cards && display.preview !== "none") || view === "stack") && <Setting label="Frames" value={display.frame ? "on" : "off"} options={FRAMES} onChange={(f) => onDisplay({ frame: f === "on" })} />}
          {cards && <Setting label="Captions" value={display.caption} options={CAPTIONS} onChange={(caption) => onDisplay({ caption })} />}
          <Setting icon="palette" label="Background" value={display.surface} options={SURFACES} onChange={(surface) => onDisplay({ surface })} />
        </>
      )}
      <MenuSeparator />
      <MenuItem icon="refresh" onClick={onReset}>{resetLabel}</MenuItem>
      {canSave && <MenuItem icon="check" onClick={onSave} disabled={saved}>{saved ? savedLabel : "Save as default"}</MenuItem>}
    </>
  );
}
