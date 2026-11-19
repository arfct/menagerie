import type { ReactNode } from "react";
import { Link } from "../lib/nav";
import { Icon } from "./Icon";
import { Menu, MenuLink } from "./Menu";

// A page's actions in the band, always in one order: Add, Comment, Share,
// then a menu for the rest. The menu takes the same large style as the
// account menu. On a phone the row holds only what fits at a finger's
// width each: Share steps into the menu under 360 pixels, or under 420
// when the row also carries people (`crowded`). The menu can open with a
// status line, the words the phone's caption leaves out.

export function PageActions({ add, addTo, comment, shareTo, shareCount = 0, before, status, crowded = false, children }: { add?: ReactNode; addTo?: string; comment?: ReactNode; shareTo?: string; shareCount?: number; before?: ReactNode; /** The menu's status line. */ status?: ReactNode; /** The row also holds people or a button, so Share folds sooner. */ crowded?: boolean; children?: ReactNode }) {
  const fold = crowded ? "420" : "360";
  return (
    <>
      {before}
      {add}
      {!add && addTo && <Link to={addTo} className="band-action" aria-label="Add" title="Add" viewTransition><Icon name="add" /></Link>}
      {comment}
      {shareTo && (
        <Link to={shareTo} className={`band-action band-comment fold-${fold}`} aria-label={shareCount > 0 ? `Share, ${shareCount} asking for access` : "Share"} title="Share" viewTransition>
          <Icon name="share" />{shareCount > 0 && <span className="band-count">{shareCount}</span>}
        </Link>
      )}
      {children && (
        <Menu triggerClassName="band-action" label="More" menuClassName="menu-large rounded-squircle-md">
          {status}
          {shareTo && <MenuLink icon="share" to={shareTo} className={`unfold-${fold}`} end={shareCount > 0 ? <span className="menu-count">{shareCount}</span> : undefined}>Share</MenuLink>}
          {children}
        </Menu>
      )}
    </>
  );
}
