import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { Link } from "../lib/nav";
import { afterWrite } from "../lib/queries";
import type { Activity, Person } from "../lib/types";
import { collectionPath } from "../lib/urls";
import { timeAgo } from "../lib/format";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";
import { Popover } from "./Popover";

// The bell (plans/49): only what asks for the person's attention, a
// collection shared with them or handed to them, someone asking to see one
// of theirs, or the day's hearts on what they made in a collection, one line
// per collection per day (plans/62 decision 7a). Friends'
// news stays on Sharing, comments on the collection. A dot, not a count, and
// nothing urgent (plans/05): opening it marks what it shows read.

interface Note { id: string; activity: Activity; read: boolean; created_at: string; hearts?: { people: number; hearts: number } | null }

const nameOf = (p: Person | null | undefined) => (p ? p.display_name || `@${p.handle}` : "Someone");

/**
 * What happened, in words, and where to go about it; null for anything the
 * bell doesn't tell. `who` is false when the line names a count of people
 * rather than the actor.
 */
export function toldOf(a: Activity, hearts?: Note["hearts"]): { text: string; to: string; who?: false } | null {
  const c = a.collection;
  if (!c) return null;
  const attrs = (a.attrs ?? {}) as { role?: string; by_request?: boolean };
  const title = c.title || "a collection";
  if (a.verb === "liked") {
    if (!hearts) return null;
    if (hearts.people > 1) return { text: `${hearts.people} people hearted things in ${title}`, to: collectionPath(c, false), who: false };
    return { text: `hearted ${hearts.hearts > 1 ? `${hearts.hearts} things` : "something"} in ${title}`, to: collectionPath(c, false) };
  }
  if (a.verb === "granted") {
    if (attrs.by_request) return { text: `let you into ${title}`, to: collectionPath(c, false) };
    if (attrs.role === "edit" || attrs.role === "admin") return { text: `invited you to edit ${title}`, to: collectionPath(c, false) };
    return { text: `shared ${title} with you`, to: collectionPath(c, false) };
  }
  if (a.verb === "transferred") return { text: `made you the owner of ${title}`, to: collectionPath(c, false) };
  // Answered in the collection's Share dialog, which its address opens.
  if (a.verb === "requested_access") return { text: `${attrs.role === "edit" ? "asked to edit" : "asked to see"} ${title}`, to: `${collectionPath(c)}/share` };
  return null;
}

export function Bell({ unread, variant, tooltip }: { unread: number; variant: "rail" | "band"; tooltip?: string }) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [failed, setFailed] = useState(false);
  const router = useRouter();
  const queryClient = useQueryClient();
  // Opening marks what it shows read and hides the dot; a different count from the server starts over.
  const [seen, setSeen] = useState({ unread, cleared: false });
  if (seen.unread !== unread) setSeen({ unread, cleared: false });
  const dot = unread > 0 && !seen.cleared;

  const load = async () => {
    setFailed(false);
    try {
      const r = await fetch("/api/me/notifications?attention=true", { credentials: "same-origin" });
      if (!r.ok) throw new Error(String(r.status));
      const items = ((await r.json()) as { items: Note[] }).items;
      setNotes(items);
      const fresh = items.filter((n) => !n.read).map((n) => n.id);
      setSeen({ unread, cleared: true });
      if (fresh.length) {
        await fetch("/api/me/notifications", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: fresh }) });
        // The rail's count comes with the session; reload it so the dot stays gone.
        await afterWrite(queryClient, router, "session");
      }
    } catch {
      setFailed(true);
    }
  };

  const label = dot ? "Notifications, something new" : "Notifications";
  const glyph = (
    <span className="bell-glyph">
      <Icon name="bell" />
      {dot && <span className="bell-dot" aria-hidden />}
    </span>
  );
  const shown = (notes ?? []).map((n) => ({ n, told: toldOf(n.activity, n.hearts) })).filter((x) => x.told);
  return (
    <Popover
      trigger={variant === "rail" ? <>{glyph}<span className="rail-hint">Notifications</span></> : glyph}
      label={label}
      tooltip={tooltip}
      side={variant === "rail" ? "top" : "bottom"}
      align={variant === "rail" ? "start" : "end"}
      triggerClassName={variant === "rail" ? "rail-row rail-reveal w-full text-left" : "btn btn-icon"}
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) void load();
      }}
    >
      <div className="flex w-[min(360px,calc(100vw-48px))] flex-col py-2" aria-busy={!notes && !failed}>
        <p className="title-small px-4 pb-1">Notifications</p>
        {failed && <p className="body-medium muted px-4 py-2">Couldn't load your notifications.</p>}
        {!notes && !failed && <p className="body-medium muted px-4 py-2">Loading…</p>}
        {notes && shown.length === 0 && <p className="body-medium muted px-4 py-2">Nothing waiting.</p>}
        {shown.length > 0 && (
          <ul className="flex flex-col">
            {shown.map(({ n, told }) => (
              <li key={n.id}>
                <Link to={told!.to} onClick={() => setOpen(false)} className="flex items-start gap-3 px-4 py-2 hover:bg-[var(--md-surface-container-high)]">
                  {n.activity.actor ? <Avatar person={n.activity.actor} size={32} /> : <span className="tile h-8 w-8 rounded-full" />}
                  <span className="min-w-0 grow">
                    <span className={`body-medium block ${n.read ? "" : "font-medium"}`}>
                      {told!.who === false ? told!.text : <><b className="font-medium">{nameOf(n.activity.actor)}</b> {told!.text}</>}
                    </span>
                    <span className="label-small muted">{timeAgo(n.created_at)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Popover>
  );
}
