import { useEffect, useState, useSyncExternalStore } from "react";
import { Form, Link, useLocation, useNavigate } from "react-router";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";
import { Menu, MenuItem } from "./Menu";
import { Mark, Wordmark } from "./Wordmark";
import { applyTheme, readTheme, serverTheme, subscribeTheme, type Theme } from "../lib/theme";
import type { Person } from "../lib/types";
import { isRootPath, personPath, tabFor } from "../lib/urls";

// The one anchor on every page (plans/09, The shell; plans/10, Layout): the
// mark, three tabs from 600 up, the search field, Add, and the account. Below
// the root on compact, a back arrow stands in for the mark.

const TABS = [
  { to: "/", key: "library", label: "Library" },
  { to: "/saved", key: "saved", label: "Saved" },
  { to: "/following", key: "following", label: "Following" },
] as const;

export function useBack() {
  const navigate = useNavigate();
  return () => {
    if (typeof window !== "undefined" && window.history.length > 1) navigate(-1);
    else navigate("/");
  };
}

export function TopBar({ me, reduced = false }: { me: Person | null; reduced?: boolean }) {
  const { pathname } = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const back = useBack();
  const atRoot = isRootPath(pathname);
  const tab = tabFor(pathname);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={`top-bar ${scrolled ? "scrolled" : ""}`}>
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-2 px-2 sm:px-4">
        {!atRoot && (
          <button type="button" className="btn btn-icon sm:hidden" aria-label="Back" onClick={back}><Icon name="back" /></button>
        )}
        <Link to="/" className={`items-center gap-2 px-2 ${!atRoot ? "hidden sm:inline-flex" : "inline-flex"}`} aria-label="Menagerie, library" viewTransition>
          <Mark size={26} />
          <Wordmark size={21} className="hidden min-[400px]:inline" />
        </Link>
        {me && !reduced && (
          <nav className="hidden items-center sm:flex" aria-label="Sections">
            {TABS.map((t) => (
              <Link key={t.key} to={t.to} className="tab" aria-current={tab === t.key ? "page" : undefined} viewTransition>{t.label}</Link>
            ))}
          </nav>
        )}
        <div className="grow" />
        {me && !reduced && (
          <>
            <Form method="get" action="/search" className="search-bar hidden w-full max-w-[560px] grow sm:flex" role="search">
              <Icon name="search" />
              <input name="q" type="search" placeholder="Search your things and lists" aria-label="Search" autoComplete="off" />
            </Form>
            <Link to="/search" className="btn btn-icon sm:hidden" aria-label="Search"><Icon name="search" /></Link>
            <div className="grow hidden sm:block" />
            <Link to="/add" className="btn btn-tonal hidden sm:inline-flex" viewTransition><Icon name="add" />Add</Link>
          </>
        )}
        {me ? (
          <Menu trigger={<Avatar person={me} size={32} />} label="Account">
            <AccountMenu me={me} />
          </Menu>
        ) : (
          <Link to={`/login?next=${encodeURIComponent(pathname)}`} className="btn btn-filled">Sign in</Link>
        )}
      </div>
    </header>
  );
}

function AccountMenu({ me }: { me: Person }) {
  const navigate = useNavigate();
  const theme = useSyncExternalStore(subscribeTheme, readTheme, serverTheme);
  const next: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
  const themeLabel: Record<Theme, string> = { system: "Theme: system", light: "Theme: light", dark: "Theme: dark" };
  const themeIcon = { system: "auto", light: "sun", dark: "moon" } as const;
  return (
    <>
      <div className="px-4 py-2">
        <div className="title-small">{me.display_name}</div>
        <div className="body-small muted">@{me.handle}</div>
      </div>
      <MenuItem icon="person" onClick={() => navigate(personPath(me.handle))}>Profile</MenuItem>
      <MenuItem icon="settings" onClick={() => navigate("/settings")}>Settings</MenuItem>
      <MenuItem icon="info" onClick={() => navigate("/support")}>Support</MenuItem>
      <MenuItem icon={themeIcon[theme]} onClick={() => applyTheme(next[theme])}>{themeLabel[theme]}</MenuItem>
      <Form method="post" action="/logout"><MenuItem icon="logout" type="submit">Sign out</MenuItem></Form>
    </>
  );
}

export function NavigationBar() {
  const { pathname } = useLocation();
  const tab = tabFor(pathname);
  const icons = { library: "bookmarks", saved: "bookmark", following: "rss" } as const;
  return (
    <nav className="nav-bar sm:hidden" aria-label="Sections">
      {TABS.map((t) => (
        <Link key={t.key} to={t.to} className="nav-item" aria-current={tab === t.key ? "page" : undefined} viewTransition>
          <span className="pill"><Icon name={icons[t.key]} /></span>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
