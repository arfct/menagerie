import { useState } from "react";
import { useFetcher } from "react-router";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { Avatar } from "./Avatar";
import type { Collection, Grant } from "../lib/types";

// The Share dialog (plans/09, Share): the preset first, as segmented buttons,
// with Public styled error and a confirmation before any widening that lets
// strangers read or write; the link with Copy; then the named grants.

interface Acl { grants: Grant[]; link: string | null }
type Preset = "private" | "link" | "friends" | "public";

const PRESETS: { key: Preset; label: string; icon: "lock" | "link" | "group" | "globe"; line: string }[] = [
  { key: "private", label: "Private", icon: "lock", line: "Only you and the people you name can see this collection." },
  { key: "link", label: "Link", icon: "link", line: "Anyone with the link can see this collection. It is not listed anywhere." },
  { key: "friends", label: "Friends", icon: "group", line: "Your friends can see this collection." },
  { key: "public", label: "Public", icon: "globe", line: "Anyone can see this collection, and search engines may index it." },
];

export function ShareDialog({ collection, acl, action, onClose }: { collection: Collection; acl: Acl; action: string; onClose: () => void }) {
  const fetcher = useFetcher();
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState<{ preset: Preset; text: string } | null>(null);
  const busy = fetcher.state !== "idle";
  const current: Preset = collection.visibility === "custom" ? "private" : (collection.visibility as Preset);
  const linkGrant = acl.grants.find((g) => g.principal_kind === "link");
  const named = acl.grants.filter((g) => g.principal_kind === "person" || g.principal_kind === "group");

  const choose = (preset: Preset) => {
    if (preset === current) return;
    if (preset === "public") return setConfirm({ preset, text: "Anyone will be able to see this collection, and search engines may index it. Public is the change that cannot be unseen." });
    fetcher.submit({ intent: "preset", preset, current }, { method: "post", action });
  };
  const setLinkRole = (role: string) => {
    if (role === "edit") return setConfirm({ preset: "link", text: "Anyone who opens the link will be able to add, change, and remove items." });
    fetcher.submit({ intent: "link", role }, { method: "post", action });
  };

  return (
    <Dialog title={`Share “${collection.title}”`} onClose={onClose}>
      <p className="body-medium muted">{PRESETS.find((p) => p.key === current)?.line}</p>
      <div className="segmented self-start" role="group" aria-label="Who can see it">
        {PRESETS.map((p) => (
          <button key={p.key} type="button" className={p.key === "public" ? "error" : ""} aria-pressed={current === p.key} disabled={busy} onClick={() => choose(p.key)}>
            <Icon name={p.icon} />{p.label}
          </button>
        ))}
      </div>

      {current === "link" && acl.link && (
        <section className="flex flex-col gap-2">
          <div className="flex gap-2">
            <input className="field" readOnly value={acl.link} onFocus={(e) => e.currentTarget.select()} aria-label="Link" />
            <button className="btn btn-tonal" type="button" onClick={async () => { await navigator.clipboard.writeText(acl.link!); setCopied(true); setTimeout(() => setCopied(false), 1500); }}><Icon name={copied ? "check" : "copy"} />{copied ? "Copied" : "Copy"}</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="label-medium muted" htmlFor="link-role">People with the link can</label>
            <select id="link-role" className="field !h-9 !w-auto" value={linkGrant?.role ?? "view"} disabled={busy} onChange={(e) => setLinkRole(e.target.value)}>
              <option value="view">view</option>
              <option value="comment">comment</option>
              <option value="edit">edit</option>
            </select>
            <button className="btn btn-text btn-sm" type="button" disabled={busy} onClick={() => fetcher.submit({ intent: "link", regenerate: "1", role: linkGrant?.role ?? "view" }, { method: "post", action })}>New link</button>
          </div>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h3 className="title-small">People</h3>
        <fetcher.Form method="post" action={action} className="flex gap-2" onSubmit={(e) => setTimeout(() => e.currentTarget.reset(), 0)}>
          <input type="hidden" name="intent" value="grant" />
          <input type="hidden" name="principal_kind" value="person" />
          <input className="field" name="principal_id" placeholder="handle" required pattern="[a-z0-9][a-z0-9\-]{1,30}[a-z0-9]" aria-label="Handle" />
          <select className="field !w-auto" name="role" defaultValue="view" aria-label="Role">
            <option value="view">view</option>
            <option value="comment">comment</option>
            <option value="edit">edit</option>
            <option value="admin">admin</option>
          </select>
          <button className="btn btn-tonal" disabled={busy} type="submit">Add</button>
        </fetcher.Form>
        {named.length > 0 && (
          <ul className="flex flex-col">
            {named.map((g) => {
              const p = g.principal as { handle?: string; name?: string; id?: string; display_name?: string; avatar?: string | null } | null;
              const label = p?.handle ? `@${p.handle}` : p?.name ?? "someone";
              return (
                <li key={`${g.principal_kind}-${p?.id ?? label}`} className="row-item !px-2">
                  {p?.handle ? <Avatar person={{ handle: p.handle, display_name: p.display_name ?? p.handle, avatar: p.avatar ?? null }} size={28} /> : <Icon name="group" />}
                  <span className="grow body-medium">{label}</span>
                  <select className="field !h-9 !w-auto" value={g.role} disabled={busy} aria-label={`Role for ${label}`} onChange={(e) => fetcher.submit({ intent: "grant", principal_kind: g.principal_kind, principal_id: p?.id ?? "", role: e.target.value }, { method: "post", action })}>
                    <option value="view">view</option>
                    <option value="comment">comment</option>
                    <option value="edit">edit</option>
                    <option value="admin">admin</option>
                  </select>
                  <button className="btn btn-icon" type="button" aria-label={`Remove ${label}`} disabled={busy} onClick={() => fetcher.submit({ intent: "revoke", principal_kind: g.principal_kind, principal_id: p?.id ?? "" }, { method: "post", action })}><Icon name="close" /></button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {fetcher.data && (fetcher.data as { error?: string }).error && <p className="body-medium text-error">{(fetcher.data as { error: string }).error}</p>}

      {confirm && (
        <Dialog title="Are you sure?" onClose={() => setConfirm(null)} actions={
          <>
            <button type="button" className="btn btn-text" onClick={() => setConfirm(null)}>Cancel</button>
            <button type="button" className="btn btn-filled" onClick={() => {
              if (confirm.preset === "link") fetcher.submit({ intent: "link", role: "edit" }, { method: "post", action });
              else fetcher.submit({ intent: "preset", preset: confirm.preset, current }, { method: "post", action });
              setConfirm(null);
            }}>Confirm</button>
          </>
        }>
          <p className="body-large">{confirm.text}</p>
        </Dialog>
      )}
    </Dialog>
  );
}
