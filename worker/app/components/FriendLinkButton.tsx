import { useState } from "react";
import { useAction } from "../lib/action";
import { personWrite } from "../server/people";
import { Icon } from "./Icon";

/** Copies the viewer's friend link (plans/26): whoever opens it gets a friend request from them. */
export function FriendLinkButton({ className = "btn btn-outlined" }: { className?: string }) {
  const act = useAction(personWrite, { scope: "person" });
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const r = await act.submit({ intent: "friend_link" });
    if (!r?.url) return;
    try {
      await navigator.clipboard.writeText(r.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard refused; the person can try again.
    }
  };
  return (
    <button type="button" className={className} disabled={act.busy} title="Copy a link that asks whoever opens it to be your friend" onClick={() => void copy()}>
      <Icon name={copied ? "check" : "link"} />{copied ? "Copied" : "Copy friend link"}
    </button>
  );
}
