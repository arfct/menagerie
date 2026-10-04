import type { ReactNode } from "react";
import { Link } from "react-router";
import { Icon } from "./Icon";
import { Menu } from "./Menu";

// A page's actions in the band, always in one order: Add, Share, then a menu
// for the rest. The menu takes the same large style as the account menu.

export function PageActions({ addTo, shareTo, before, children }: { addTo?: string; shareTo?: string; before?: ReactNode; children?: ReactNode }) {
  return (
    <>
      {before}
      {addTo && <Link to={addTo} className="band-action" aria-label="Add" title="Add" viewTransition><Icon name="add" /></Link>}
      {shareTo && <Link to={shareTo} className="band-action" aria-label="Share" title="Share" viewTransition><Icon name="share" /></Link>}
      {children && (
        <Menu triggerClassName="band-action" label="More" menuClassName="menu-large rounded-squircle-md">
          {children}
        </Menu>
      )}
    </>
  );
}
