import type { ReactNode } from "react";
import { Link } from "../lib/nav";
import { Icon } from "./Icon";
import { Menu } from "./Menu";

// A page's actions in the band, always in one order: Add, Comment, Share,
// then a menu for the rest. The menu takes the same large style as the
// account menu.

export function PageActions({ add, addTo, comment, shareTo, before, children }: { add?: ReactNode; addTo?: string; comment?: ReactNode; shareTo?: string; before?: ReactNode; children?: ReactNode }) {
  return (
    <>
      {before}
      {add}
      {!add && addTo && <Link to={addTo} className="band-action" aria-label="Add" title="Add" viewTransition><Icon name="add" /></Link>}
      {comment}
      {shareTo && <Link to={shareTo} className="band-action" aria-label="Share" title="Share" viewTransition><Icon name="share" /></Link>}
      {children && (
        <Menu triggerClassName="band-action" label="More" menuClassName="menu-large rounded-squircle-md">
          {children}
        </Menu>
      )}
    </>
  );
}
