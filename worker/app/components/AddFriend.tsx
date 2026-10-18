import { useState } from "react";
import { useAction } from "../lib/action";
import { Link } from "../lib/nav";
import { personWrite } from "../server/people";
import { FriendLinkButton, QrCode, SendFriendLink } from "./FriendLinkButton";
import { Icon } from "./Icon";
import { Popover } from "./Popover";

// Add a friend (plans/48): one button, top right on Sharing, whose popover
// holds every way in: an email address, the friend link to copy or share,
// its QR code for across a table, and finding someone by name. Adding is the
// viewer's own act; nothing here emails anyone.

/**
 * Adds by email: an address on an account, first or added later, adds that
 * person now; any other waits, with nothing sent, and becomes an add when
 * the address joins. The addresses typed here are shown to no one else.
 */
function AddByEmail() {
  const [round, setRound] = useState(0);
  const act = useAction(personWrite, { scope: "person", onDone: (r) => r?.sent && setRound((n) => n + 1) });
  const sent = act.data?.sent;
  return (
    <div className="flex flex-col gap-1">
      <act.Form key={round} className="flex items-start gap-2">
        <input type="hidden" name="intent" value="invite_friend" />
        <input className="field" name="email" type="email" required autoComplete="off" placeholder="Their email" aria-label="Add someone to your Friends by their email" />
        <button className="btn btn-tonal" type="submit" disabled={act.busy}>Add</button>
      </act.Form>
      {sent === "added" && <p className="body-small muted">Added {act.data?.to} to your Friends. They'll see it in Menagerie, and can add you back.</p>}
      {sent === "invite" && (
        <>
          <p className="body-small muted">{act.data?.to} isn't on Menagerie yet. Nothing is sent; they'll be in your Friends when they join.</p>
          <SendFriendLink to={act.data?.to ?? ""} />
        </>
      )}
      {act.error && <p className="body-small text-error">{act.error}</p>}
    </div>
  );
}

export function AddFriend({ className = "btn btn-tonal" }: { className?: string }) {
  const link = useAction(personWrite, {});
  const [url, setUrl] = useState<string | null>(null);
  // The friend link, made or read the first time the popover opens, for its QR code.
  const load = async () => {
    const r = await link.submit({ intent: "friend_link" });
    if (r?.url) setUrl(r.url);
  };
  return (
    <Popover trigger={<><Icon name="add" />Add a friend</>} label="Add a friend" triggerClassName={className} onOpen={() => void load()}>
      <div className="flex w-[min(340px,calc(100vw-48px))] flex-col gap-4 px-4 py-3">
        <p className="title-small">Add a friend</p>
        <AddByEmail />
        <div className="flex flex-col items-start gap-2">
          <p className="body-small muted">Or send your friend link. It opens your profile, where they can add you.</p>
          <FriendLinkButton className="btn btn-outlined" />
          {url && <QrCode url={url} />}
        </div>
        <Link to="/search" className="link body-medium">Find someone by name</Link>
      </div>
    </Popover>
  );
}
