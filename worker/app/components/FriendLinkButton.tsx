import qrcode from "qrcode-generator";
import { useState, useSyncExternalStore } from "react";
import { useAction } from "../lib/action";
import { personWrite } from "../server/people";
import { Icon } from "./Icon";

// The viewer's friend link (plans/26, plans/48): their profile's address,
// where whoever opens it can add them to their Friends. On a phone it goes
// out through the system share sheet; elsewhere it's copied. The QR code is
// for handing it across a table.

const touch = () => typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;
const noSubscribe = () => () => {};

/** Shares or copies the viewer's friend link. */
export function FriendLinkButton({ className = "btn btn-outlined" }: { className?: string }) {
  const act = useAction(personWrite, { scope: "person" });
  const [copied, setCopied] = useState(false);
  // Known only in the browser; the server draws the copy button.
  const phone = useSyncExternalStore(noSubscribe, touch, () => false);
  const send = async () => {
    const r = await act.submit({ intent: "friend_link" });
    if (!r?.url) return;
    try {
      if (phone) {
        await navigator.share({ title: "Add me on Menagerie", url: r.url });
        return;
      }
      await navigator.clipboard.writeText(r.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Share dismissed, or the clipboard refused; the person can try again.
    }
  };
  return (
    <button type="button" className={className} disabled={act.busy} title="A link to your profile, where anyone can add you to their Friends" onClick={() => void send()}>
      <Icon name={copied ? "check" : "link"} />{copied ? "Copied" : phone ? "Share friend link" : "Copy friend link"}
    </button>
  );
}

/**
 * Sends the viewer's friend link to an address that isn't on Menagerie yet
 * (plans/48), from the viewer's own mail app or, on a phone, the share sheet.
 * The viewer sends it; Menagerie emails no one about friends.
 */
export function SendFriendLink({ to }: { to: string }) {
  const act = useAction(personWrite, { scope: "person" });
  const phone = useSyncExternalStore(noSubscribe, touch, () => false);
  const send = async () => {
    const r = await act.submit({ intent: "friend_link" });
    if (!r?.url) return;
    const text = `I keep my lists of places, books, and finds on Menagerie. Add me there: ${r.url}`;
    try {
      if (phone) await navigator.share({ title: "Add me on Menagerie", text, url: r.url });
      else window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent("Add me on Menagerie")}&body=${encodeURIComponent(text)}`;
    } catch {
      // Share dismissed; the person can try again.
    }
  };
  return (
    <button type="button" className="btn btn-tonal btn-sm self-start" disabled={act.busy} onClick={() => void send()}>
      <Icon name="share" />Send them your friend link
    </button>
  );
}

/** The friend link as a QR code, drawn in the page's own ink. */
function QrCode({ url }: { url: string }) {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let row = 0; row < n; row++) for (let col = 0; col < n; col++) if (qr.isDark(row, col)) d += `M${col} ${row}h1v1h-1z`;
  return (
    <svg viewBox={`-2 -2 ${n + 4} ${n + 4}`} width={192} height={192} role="img" aria-label="QR code for your friend link" shapeRendering="crispEdges">
      <rect x={-2} y={-2} width={n + 4} height={n + 4} fill="var(--md-surface-container-lowest, #fff)" />
      <path d={d} fill="currentColor" />
    </svg>
  );
}

/** Shows or hides the friend link's QR code. */
export function FriendLinkQr() {
  const act = useAction(personWrite, { scope: "person" });
  const [url, setUrl] = useState<string | null>(null);
  const toggle = async () => {
    if (url) return setUrl(null);
    const r = await act.submit({ intent: "friend_link" });
    if (r?.url) setUrl(r.url);
  };
  return (
    <div className="flex flex-col items-start gap-3">
      <button type="button" className="btn btn-text" disabled={act.busy} aria-expanded={Boolean(url)} onClick={() => void toggle()}>
        <Icon name={url ? "close" : "image"} />{url ? "Hide QR code" : "Show QR code"}
      </button>
      {url && (
        <figure className="flex flex-col items-start gap-2">
          <QrCode url={url} />
          <figcaption className="body-small muted">Scanned, it opens your profile, where they can add you to their Friends.</figcaption>
        </figure>
      )}
    </div>
  );
}
