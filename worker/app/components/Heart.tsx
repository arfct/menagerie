import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { afterWrite } from "../lib/queries";
import { createPortal } from "react-dom";
import type { components } from "@menagerie/spec/types";
import { Icon } from "./Icon";

// The heart (plans/61): one control for an item, a comment, a collection, or
// a part of a thing. A tap sets the heart and a second tap takes it back; a
// long press or a right click opens the picker, six emoji and More, which
// searches every emoji. One reaction per person per target: choosing another
// replaces it, choosing the one set takes it back. Beside the control, once
// anyone has reacted, the summary: the three most used emoji, most used
// first, then the total, the viewer's own outlined (decision 14).

export type Reactions = components["schemas"]["Reactions"];
export type HeartTarget = { item: string } | { comment: string } | { collection: string };

export const HEART = "♥";
/** The picker's shortcut row (decision 15); any one emoji is accepted. */
export const PICKS = [HEART, "😂", "😮", "😢", "🔥", "👏"];
export const NO_REACTIONS: Reactions = { counts: {}, total: 0, mine: null };
const LONG_PRESS_MS = 450;

/** The up to three most used emoji, most used first; ties keep the heart first, then the order they came in. */
export function topEmoji(r: Reactions, n = 3): [string, number][] {
  return Object.entries(r.counts)
    .filter(([, c]) => c > 0)
    .sort((a, b) => b[1] - a[1] || (a[0] === HEART ? -1 : b[0] === HEART ? 1 : 0))
    .slice(0, n);
}

/** The reactions as they will be once the viewer's choice lands, so the control answers at once. */
export function withMine(r: Reactions, emoji: string | null): Reactions {
  const counts = { ...r.counts };
  let total = r.total;
  if (r.mine) {
    counts[r.mine] = Math.max(0, (counts[r.mine] ?? 0) - 1);
    if (counts[r.mine] === 0) delete counts[r.mine];
    total = Math.max(0, total - 1);
  }
  if (emoji) {
    counts[emoji] = (counts[emoji] ?? 0) + 1;
    total += 1;
  }
  return { counts, total, mine: emoji };
}

function Glyph({ emoji, filled = true }: { emoji: string; filled?: boolean }) {
  return emoji === HEART ? <Icon name={filled ? "heart-filled" : "heart"} className="heart-glyph" /> : <span className="heart-emoji" aria-hidden>{emoji}</span>;
}

/** The summary alone, for a card: nothing until someone reacts. */
export function HeartSummary({ reactions, className = "" }: { reactions: Reactions | null | undefined; className?: string }) {
  if (!reactions || reactions.total === 0) return null;
  const top = topEmoji(reactions);
  return (
    <span className={`heart-summary ${className}`} aria-label={`${reactions.total} ${reactions.total === 1 ? "reaction" : "reactions"}`}>
      {top.map(([e]) => <span key={e} className={`heart-summary-emoji ${reactions.mine === e ? "mine" : ""}`}><Glyph emoji={e} /></span>)}
      <span className="heart-total">{reactions.total}</span>
    </span>
  );
}

/** PUT or DELETE /hearts; the answer is the target's reactions. */
export async function sendHeart(collection: string, target: HeartTarget, part: string | null | undefined, emoji: string | null): Promise<Reactions> {
  const res = await fetch("/api/hearts", {
    method: emoji ? "PUT" : "DELETE",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ collection, target, ...(part ? { part } : {}), ...(emoji ? { emoji } : {}) }),
  });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as Reactions;
}

/**
 * Long press and right click for a control whose tap does something else:
 * the press opens after LONG_PRESS_MS and swallows the click that follows,
 * so the picker it opened stays open.
 */
export function usePressMenu(open: (anchor: HTMLElement) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const swallow = useRef(false);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);
  return {
    swallowed: () => {
      const s = swallow.current;
      swallow.current = false;
      return s;
    },
    handlers: {
      // A menu around the control (an item's, plans/52) leaves this press to the picker.
      "data-own-menu": "",
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
        if (e.pointerType === "mouse") return;
        const el = e.currentTarget;
        start.current = { x: e.clientX, y: e.clientY };
        clear();
        timer.current = setTimeout(() => {
          swallow.current = true;
          open(el);
        }, LONG_PRESS_MS);
      },
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
        if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) clear();
      },
      onPointerUp: clear,
      onPointerCancel: clear,
      onContextMenu: (e: React.MouseEvent<HTMLElement>) => {
        e.preventDefault();
        e.stopPropagation();
        clear();
        open(e.currentTarget);
      },
    },
  };
}

/** The picker, at an element: the six, More, and under More a search over every emoji. */
export function HeartPicker({ anchor, mine, onPick, onClose }: { anchor: HTMLElement; mine: string | null; onPick: (emoji: string) => void; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const [q, setQ] = useState("");
  const [all, setAll] = useState<{ emoji: string; words: string }[] | null>(null);
  const [place, setPlace] = useState<CSSProperties>({ visibility: "hidden" });

  useLayoutEffect(() => {
    const a = anchor.getBoundingClientRect();
    const p = panel.current?.getBoundingClientRect();
    const w = p?.width ?? 280;
    const h = p?.height ?? 52;
    const left = Math.min(Math.max(8, a.left + a.width / 2 - w / 2), window.innerWidth - w - 8);
    const above = a.top - h - 8;
    setPlace({ left, top: above >= 8 ? above : Math.min(a.bottom + 8, window.innerHeight - h - 8) });
  }, [anchor, more, all]);

  useEffect(() => {
    // A press outside closes it; the release of the long press that opened it is not a press.
    const down = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key);
    };
  }, [anchor, onClose]);

  const openMore = () => {
    setMore(true);
    if (!all) void import("../lib/emoji-data.generated").then((m) => setAll(m.EMOJI.split("\n").map((line) => ({ emoji: line.slice(0, line.indexOf(" ")), words: line.slice(line.indexOf(" ") + 1) }))));
  };
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = all ? all.filter((x) => words.every((w) => x.words.includes(w) || x.emoji === w)).slice(0, 120) : [];

  return createPortal(
    <div ref={panel} className="heart-picker popover" role="dialog" aria-label="React" style={{ position: "fixed", ...place }} onContextMenu={(e) => e.preventDefault()}>
      <div className="heart-picks">
        {PICKS.map((e) => (
          <button key={e} type="button" className={`heart-pick ${mine === e ? "on" : ""}`} aria-pressed={mine === e} aria-label={e === HEART ? "Heart" : e} onClick={() => onPick(e)}>
            {e === HEART ? <Icon name="heart-filled" className="heart-glyph" /> : e}
          </button>
        ))}
        {!more && <button type="button" className="heart-pick heart-more" onClick={openMore}>More</button>}
      </div>
      {more && (
        <div className="heart-search">
          <input className="field" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search emoji" aria-label="Search emoji" autoFocus autoComplete="off" />
          <div className="heart-grid" role="listbox" aria-label="Emoji">
            {!all && <span className="body-small muted">Loading…</span>}
            {found.map((x) => (
              <button key={x.emoji} type="button" role="option" aria-selected={mine === x.emoji} className={`heart-pick ${mine === x.emoji ? "on" : ""}`} title={x.words.split(" · ")[0]} onClick={() => onPick(x.emoji)}>{x.emoji}</button>
            ))}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

/**
 * The heart on one target. `variant` sizes it: an item's action row, a
 * comment's line, or a page header's band. Without `canReact` it is the
 * summary alone.
 */
export function Heart({ collectionId, target, part, reactions, canReact, variant = "action", onChange }: {
  collectionId: string;
  target: HeartTarget;
  part?: string | null;
  reactions: Reactions | null | undefined;
  canReact: boolean;
  variant?: "action" | "comment" | "band";
  onChange?: (r: Reactions) => void;
}) {
  const given = reactions ?? NO_REACTIONS;
  const [state, setState] = useState(given);
  // The page's data is the truth once it changes; until then, the viewer's own taps.
  const [seen, setSeen] = useState(given);
  if (JSON.stringify(seen) !== JSON.stringify(given)) {
    setSeen(given);
    setState(given);
  }
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const press = usePressMenu((el) => setAnchor(el));
  const router = useRouter();
  const queryClient = useQueryClient();

  const choose = async (emoji: string | null) => {
    const before = state;
    setState(withMine(state, emoji));
    try {
      const next = await sendHeart(collectionId, target, part, emoji);
      setState(next);
      onChange?.(next);
      // The lists and the item read it back; a heart on a comment lives in its thread, which keeps its own.
      if (!("comment" in target)) void afterWrite(queryClient, router, "status");
    } catch {
      setState(before);
    }
  };

  if (!canReact) return <HeartSummary reactions={state} className={`heart-${variant}`} />;
  const label = state.mine ? (state.mine === HEART ? "Take back your heart" : `Take back your ${state.mine}`) : "Heart";
  return (
    <span className={`heart heart-${variant}`}>
      <button
        type="button"
        className={`heart-control ${state.mine ? "on" : ""} ${variant === "action" ? "btn item-action" : ""}`}
        aria-pressed={Boolean(state.mine)}
        aria-label={label}
        aria-haspopup="dialog"
        title="Heart; hold or right click for more"
        {...press.handlers}
        onClick={() => {
          if (press.swallowed()) return;
          void choose(state.mine ? null : HEART);
        }}
      >
        {state.mine ? <Glyph emoji={state.mine} /> : <Icon name="heart" className="heart-glyph" />}
      </button>
      <HeartSummary reactions={state} />
      {anchor && (
        <HeartPicker
          anchor={anchor}
          mine={state.mine}
          onClose={() => setAnchor(null)}
          onPick={(e) => {
            setAnchor(null);
            void choose(e === state.mine ? null : e);
          }}
        />
      )}
    </span>
  );
}
