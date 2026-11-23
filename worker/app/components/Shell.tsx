import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useRoot } from "../lib/session";
import { Link, useGo, useHere } from "../lib/nav";
import { afterWrite, collectionsQuery } from "../lib/queries";
import { useAgentDialog } from "./AgentDialog";
import { logout } from "../server/auth";
import { Avatar } from "./Avatar";
import { AddPopover } from "./AddPopover";
import { Bell } from "./Bell";
import { useRefreshOnRefocus } from "../lib/refresh";
import { useContextMenu, useMenuDeps } from "./ContextMenu";
import { collectionEntries } from "../lib/menus";
import type { NavCollection } from "../server/session";
import { Icon } from "./Icon";
import { SignIn } from "./SignIn";
import { DndProvider, useRailTarget } from "./ItemDnd";
import { Menu, MenuItem, MenuLink, MenuSeparator } from "./Menu";
import { Mark, Wordmark } from "./Wordmark";
import { typeMeta, type CollectionSummary, type IconName, type Person } from "../lib/types";
import { collectionIdPath, collectionPath, personPath, tabFor, viewTitle, type Destination } from "../lib/urls";
import { closedRail, isFramedPage, readRail, serverRail, setRail, subscribeRail, type Rail } from "../lib/rail";
import { useFramed } from "../lib/framed";

// The shell (plans/11, The shell). Desktop: an 80-pixel band over a
// 240-pixel column and the content, everything in the band centered
// vertically. The column holds search, the four destinations, a plus that
// opens New collection and Add something, then the person's collections. Phone: a top bar with the mark, which opens a menu that
// pushes the page over, and the view's title centered. From 640 up the
// column collapses to its icons (plans/53): the button at the column's end
// closes it, and the mark, which takes the wordmark's place, opens it again.
// In a frame (plans/70) the column is hidden until the person opens it with
// the mark, for the tab's session, and the same button hides it again.

/** The wide screen's column: open, its icons, or hidden in a frame (lib/rail.ts). */
function useRail(): Rail {
  return useSyncExternalStore(subscribeRail, readRail, serverRail);
}

/** Whether the wide screen's column shows only its icons. */
function useRailCollapsed(): boolean {
  return useRail() === "collapsed";
}

const DESTINATIONS: { key: Destination; to: string; label: string; icon: IconName }[] = [
  { key: "gallery", to: "/", label: "Gallery", icon: "gallery" },
  // Sharing: friends, what they share, and requests waiting. Its address stays /friends.
  { key: "friends", to: "/friends", label: "Sharing", icon: "people" },
  { key: "saved", to: "/saved", label: "Saved", icon: "bookmark" },
  { key: "collections", to: "/collections", label: "Collections", icon: "collections" },
];

export function Shell({ me, nav = [], bare, children }: { me: Person | null; nav?: NavCollection[]; bare: boolean; children: ReactNode }) {
  const { pathname, search } = useHere();
  // The menu is open for the address it was opened at, so any navigation closes it.
  const here = pathname + search;
  const [openAt, setOpenAt] = useState<string | null>(null);
  const menuOpen = openAt === here;
  const setMenuOpen = (open: boolean | ((was: boolean) => boolean)) => setOpenAt((typeof open === "function" ? open(menuOpen) : open) ? here : null);
  const signedIn = Boolean(me);
  const title = viewTitle(pathname, search);
  const about = pathname === "/about" || (pathname === "/" && !signedIn);
  const withRail = signedIn && !bare && !about;
  const inbox = useRoot()?.inbox ?? 0;
  const refreshing = useRefreshOnRefocus();
  const collapsed = useRailCollapsed();
  const framed = useFramed();
  // The mark opens the push menu on a phone and the collapsed column on a wider screen.
  const onMark = () => {
    if (window.matchMedia("(min-width: 640px)").matches) setRail("open");
    else setMenuOpen((v) => !v);
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenAt(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <DndProvider>
    <div className={`shell ${withRail ? "with-rail" : ""} ${pathname === "/" && signedIn ? "over-field" : about ? "over-field-wide" : ""}`} data-menu={menuOpen ? "open" : undefined}>
      {withRail && (
        <aside className="push-menu" aria-label="Menu" aria-hidden={!menuOpen} inert={!menuOpen}>
          <div className="push-menu-head"><Link to="/" aria-label="Menagerie, gallery"><Wordmark size={26} /></Link></div>
          <Rail pathname={pathname} me={me} nav={nav} />
          <MenuCollections open={menuOpen} />
          {me && <RailAccount me={me} />}
        </aside>
      )}
      <div className="shell-body">
        <header className="band">
          <div className="band-name">
            {withRail && (
              <button type="button" className="band-mark" aria-label="Menu" aria-expanded={menuOpen} onClick={onMark}>
                <Mark size={28} />
              </button>
            )}
            <Link to="/" className={`band-wordmark ${withRail ? "" : "always"}`} aria-label="Menagerie">
              <Wordmark size={28} />
            </Link>
            {withRail && <button type="button" className="btn btn-icon rail-close" aria-label={framed ? "Hide sidebar" : "Collapse sidebar"} title={framed ? "Hide sidebar" : "Collapse sidebar"} onClick={() => setRail(closedRail(isFramedPage()))}><Icon name="sidebar" /></button>}
            {!withRail && <Link to="/" className="band-mark-plain" aria-label="Menagerie"><Mark size={28} /></Link>}
            {/* While the page loads again after coming back to it: beside the mark on a phone, at the band's end on desktop. */}
            {refreshing && <span className="band-spinner expanded:hidden" role="status" aria-label="Refreshing" />}
          </div>
          <div className="band-view">
            {/* A page can name itself here (a collection's title, with a back button); otherwise the view's title shows. */}
            <div id="band-back" className="band-back-slot" />
            <div id="band-title" className="band-title" />
            {title && !bare && !about && <Link to={title.to} className="view-title view-default" viewTransition>{title.label}</Link>}
            {/* A page can put a one-line caption beside its title (the Gallery's summary). */}
            <div id="band-caption" className="band-caption" />
            <span className="grow" />
            <div id="band-actions" className="band-actions" />
            {refreshing && <span className="band-spinner hidden expanded:block" role="status" aria-label="Refreshing" />}
            {me ? (
              // On desktop the account sits at the foot of the column; the phone, and a frame with the column hidden, keep it here.
              <div className="band-account">
                <Bell unread={inbox} variant="band" />
                <Menu trigger={<Avatar person={me} size={32} />} label="Account">
                  <AccountMenu me={me} />
                </Menu>
              </div>
            ) : (
              !bare && <SignIn next={pathname} className="btn btn-filled">Sign in</SignIn>
            )}
          </div>
        </header>
        <div className="shell-columns">
          {withRail && (
            <nav className="rail" aria-label="Sections" data-collapsed={collapsed || undefined}>
              {/* The destinations sit centered in the column; the account stays at its foot. */}
              <div className="rail-group"><Rail pathname={pathname} me={me} nav={nav} collapsed={collapsed} /></div>
              {me && <RailAccount me={me} />}
            </nav>
          )}
          <div id="app-main" className="shell-main">{children}</div>
        </div>
        {menuOpen && <button type="button" className="push-scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
      </div>
    </div>
    </DndProvider>
  );
}

/** Search first, then the destinations, then the plus, then the person's collections, all on the same rhythm. */
function Rail({ pathname, me, nav, collapsed = false }: { pathname: string; me: Person | null; nav: NavCollection[]; collapsed?: boolean }) {
  const tab = tabFor(pathname);
  const waiting = useRoot()?.waiting ?? 0;
  return (
    <>
      <RailSearch collapsed={collapsed} />
      {DESTINATIONS.map((d) => (
        <RailDestination key={d.key} d={d} collapsed={collapsed} current={tab === d.key && !(d.key === "collections" && nav.some((c) => pathname.startsWith(navPath(c, me))))} waiting={waiting} />
      ))}
      <RailPlus />
      {/* The person's own collections, below the plus and the same size as the destinations, newest change first. */}
      {me && nav.length > 0 && (
        <ul className="rail-collections" aria-label="Your collections">
          {nav.slice(0, RAIL_LIMIT).map((c) => <RailCollection key={c.id} c={c} me={me} collapsed={collapsed} current={pathname.startsWith(navPath(c, me))} />)}
          {nav.length > RAIL_LIMIT && <RailAll count={nav.length} />}
        </ul>
      )}
    </>
  );
}

/** A destination in the rail. Saved takes drops (plans/52): things dragged onto it are saved there. */
function RailDestination({ d, current, waiting, collapsed }: { d: (typeof DESTINATIONS)[number]; current: boolean; waiting: number; collapsed: boolean }) {
  const { ref, over } = useRailTarget(d.key === "saved" ? { kind: "collection", collectionId: null, canEdit: true, title: "Saved", path: "/saved", saved: true } : null);
  return (
    <Link ref={ref} to={d.to} className={`rail-row ${over ? "drop-over" : ""}`} aria-current={current ? "page" : undefined} viewTransition prefetch="intent" title={collapsed ? d.label : undefined}>
      <Icon name={d.icon} />
      <span className="rail-label">{d.label}</span>
      {d.key === "friends" && waiting > 0 && <span className="rail-count" aria-label={`${waiting} new`}>{waiting}</span>}
    </Link>
  );
}

/** The rail's plus: a menu of New collection and Add something, the second opening the Add flow beside it. Things dropped on it make a new collection (plans/52). */
function RailPlus() {
  const anchor = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState(false);
  const { ref, over } = useRailTarget({ kind: "new" });
  // Collapsed, the hint is hidden, so the icon is named by its tooltip (plans/53).
  const collapsed = useRailCollapsed();
  return (
    <div ref={(el) => { anchor.current = el; ref(el); }} className={over ? "drop-over" : undefined}>
      <Menu trigger={<><Icon name="add" /><span className="rail-hint">New</span></>} label="New" tooltip={collapsed ? "New" : undefined} triggerClassName="rail-row rail-reveal bg-transparent border-0 cursor-pointer" align="start">
        <MenuLink icon="collections" to="/new">New collection</MenuLink>
        <MenuItem icon="add" onClick={() => setAdding(true)}>Add something</MenuItem>
      </Menu>
      <AddPopover anchor={anchor} open={adding} onOpenChange={setAdding} />
    </div>
  );
}

const RAIL_LIMIT = 8;

/** "All N", past the rail's collections. A drag held over it opens the Collections page, where each collection takes the drop (plans/52). */
function RailAll({ count }: { count: number }) {
  const { ref, over } = useRailTarget({ kind: "open", path: "/collections" });
  return (
    <li>
      <Link ref={ref} to="/collections" className={`rail-row muted ${over ? "drop-over" : ""}`} prefetch="intent">
        <Icon name="more" />
        <span className="rail-label">All {count}</span>
      </Link>
    </li>
  );
}

/** A collection's address from the rail's light record: its readable path when it has a slug, its permanent one otherwise. */
function navPath(c: NavCollection, me: Person | null): string {
  return c.slug && me ? `/@${me.handle}/${c.slug}` : collectionIdPath(c);
}

function RailCollection({ c, me, current, collapsed }: { c: NavCollection; me: Person; current: boolean; collapsed: boolean }) {
  const deps = useMenuDeps();
  const { pathname } = useHere();
  const path = navPath(c, me);
  const menu = useContextMenu(() => collectionEntries({ c: { id: c.id, title: c.title, kind: c.kind as CollectionSummary["kind"] }, path, admin: true, signedIn: true, here: pathname }, deps));
  const icon: IconName = c.item_type ? typeMeta({ media_type: c.item_type, subtype: c.item_subtype }).icon : "bookmarks";
  // The person's own collections take drops (plans/52); held over, one opens.
  const { ref, over } = useRailTarget({ kind: "collection", collectionId: c.id, canEdit: true, title: c.title, path });
  return (
    <li>
      <Link ref={ref} to={path} className={`rail-row ${over ? "drop-over" : ""}`} aria-current={current ? "page" : undefined} prefetch="intent" title={collapsed ? c.title : undefined} {...menu}>
        <Icon name={icon} />
        <span className="rail-label min-w-0 truncate">{c.title}</span>
      </Link>
    </li>
  );
}

/**
 * Search, first in the column. On desktop it searches as you type: the first
 * keystroke opens the search page, later ones replace its query, and the
 * band's title becomes the query. In the phone menu it searches on Enter,
 * because opening the page closes the menu.
 */
function RailSearch({ collapsed }: { collapsed: boolean }) {
  const navigate = useGo();
  const { pathname, search } = useHere();
  const onSearch = pathname === "/search";
  const urlQ = onSearch ? new URLSearchParams(search).get("q") ?? "" : "";
  const [q, setQ] = useState(urlQ);
  const [seenPath, setSeenPath] = useState(pathname);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const id = useId();
  // Leaving the search page clears the field; arriving takes the query from the address.
  if (pathname !== seenPath) {
    setSeenPath(pathname);
    setQ(urlQ);
  }
  const onChange = (value: string) => {
    setQ(value);
    if (!window.matchMedia("(min-width: 640px)").matches) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const to = value.trim() ? `/search?q=${encodeURIComponent(value)}` : "/search";
      navigate(to, { replace: pathname === "/search", preventScrollReset: true });
    }, 160);
  };
  return (
    <form role="search" className="rail-row rail-search" onSubmit={(e) => { e.preventDefault(); void navigate(q.trim() ? `/search?q=${encodeURIComponent(q)}` : "/search"); }}>
      {/* The icon is the field's label, so clicking it focuses the field. */}
      {/* In the collapsed column the field is hidden, so the icon opens the column and focuses it. */}
      <label htmlFor={id} className="flex cursor-text" aria-hidden title={collapsed ? "Search" : undefined} onClick={(e) => {
        if (!collapsed || !window.matchMedia("(min-width: 640px)").matches) return;
        e.preventDefault();
        setRail("open");
        requestAnimationFrame(() => document.getElementById(id)?.focus());
      }}><Icon name="search" /></label>
      <input id={id} name="q" type="search" placeholder="Search" aria-label="Search" autoComplete="off" value={q} onChange={(e) => onChange(e.target.value)} />
    </form>
  );
}

/** The phone menu lists the person's collections by title, loaded the first time it opens. */
function MenuCollections({ open }: { open: boolean }) {
  const { data } = useQuery({ ...collectionsQuery, enabled: open });
  const own = (data?.collections ?? []).filter((c) => c.kind !== "saved");
  if (own.length === 0) return null;
  return (
    <div className="rail-section mt-7">
      <p className="type-label mb-2">Your collections</p>
      <ul className="flex flex-col">
        {own.slice(0, 12).map((c) => (
          <li key={c.id}><Link to={collectionPath(c)} className="title-serif block truncate py-1.5 text-[17px]" prefetch="intent">{c.title}</Link></li>
        ))}
      </ul>
    </div>
  );
}

/** The account at the foot of the column, lined up with the icons above it, the bell over it; both open upward. */
function RailAccount({ me }: { me: Person }) {
  const inbox = useRoot()?.inbox ?? 0;
  const collapsed = useRailCollapsed();
  return (
    <div className="rail-account">
      {/* The bell sits just above the account (plans/49). */}
      <Bell unread={inbox} variant="rail" tooltip={collapsed ? "Notifications" : undefined} />
      <Menu trigger={<><Avatar person={me} size={32} /><span className="rail-hint">{me.display_name || `@${me.handle}`}</span></>} label="Account" tooltip={collapsed ? me.display_name || `@${me.handle}` : undefined} side="top" align="start" triggerClassName="rail-row rail-reveal w-full text-left" menuClassName="menu-large menu-rail rounded-squircle-md">
        <AccountMenu me={me} />
      </Menu>
    </div>
  );
}

/** Profile, settings, and support (which links the legal pages); sign out. The theme follows the system, with a choice in Settings. */
function AccountMenu({ me }: { me: Person }) {
  const connectAgent = useAgentDialog();
  const signOut = useServerFn(logout);
  const router = useRouter();
  const queryClient = useQueryClient();
  const go = useGo();
  const leave = async () => {
    await signOut();
    await afterWrite(queryClient, router, "all");
    await go("/");
  };
  return (
    <>
      <div className="menu-head">
        <div className="title-small">{me.display_name}</div>
        <div className="body-small muted">@{me.handle}</div>
      </div>
      <MenuLink icon="person" to={personPath(me.handle)}>Profile</MenuLink>
      <MenuLink icon="tune" to="/settings">Settings</MenuLink>
      <MenuLink icon="delete" to="/deleted">Recently deleted</MenuLink>
      <MenuItem icon="agent" onClick={connectAgent}>Connect an agent</MenuItem>
      <MenuLink icon="help" to="/support">Support</MenuLink>
      <MenuSeparator />
      <MenuItem icon="logout" onClick={() => void leave()}>Sign out</MenuItem>
    </>
  );
}
