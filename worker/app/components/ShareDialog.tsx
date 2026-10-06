import { useState } from "react";
import { useAction } from "../lib/action";
import type { Collection, Grant } from "../lib/types";
import { collectionWrite } from "../server/collections";
import { Avatar } from "./Avatar";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";

// The Share dialog (plans/09, Share), shaped like a document's: a line to
// add people at the top, the people with access under it with their roles,
// a button that copies an invite link carrying its key, and at the foot the
// general access as a choice (private, friends, anyone with the link,
// public) with the level it grants. Public asks once, the way a link that
// grants editing asks once.

interface Acl { grants: Grant[]; link: string | null }
type Preset = "private" | "friends" | "link" | "public";
type Level = "view" | "comment" | "edit";

// The people listed always have access; the general access adds everyone who fits it.
const PRESETS: { key: Preset; label: string; icon: "lock" | "group" | "link" | "globe"; line: (level: string) => string }[] = [
  { key: "private", label: "Private", icon: "lock", line: () => "Only the people listed above." },
  { key: "friends", label: "Friends", icon: "group", line: (l) => `The people listed above, and your friends can ${l}.` },
  { key: "link", label: "Anyone with the link", icon: "link", line: (l) => `The people listed above, and anyone with the link can ${l}. It is not listed anywhere.` },
  { key: "public", label: "Anyone on the web", icon: "globe", line: (l) => `The people listed above, and anyone can ${l}; search engines may index it.` },
];
const LEVELS: { key: Level; label: string }[] = [
  { key: "view", label: "Viewer" },
  { key: "comment", label: "Commenter" },
  { key: "edit", label: "Editor" },
];
const ROLES = ["view", "comment", "edit", "admin"] as const;

export function ShareDialog({ collection, acl, onClose }: { collection: Collection; acl: Acl; onClose: () => void }) {
  const act = useAction(collectionWrite, { extra: { collection_id: collection.id }, scope: "collections" });
  const [copied, setCopied] = useState(false);
  // The role chosen beside the add line is what an invite link grants too; a link never grants admin.
  const [addRole, setAddRole] = useState<(typeof ROLES)[number]>("view");
  const linkRole: Level = addRole === "admin" ? "edit" : addRole;
  const [confirm, setConfirm] = useState<{ preset: Preset; level: Level; text: string } | null>(null);
  const busy = act.busy;
  const current: Preset = collection.visibility === "custom" ? "private" : (collection.visibility as Preset);
  // The choice shows at once; the collection's own state replaces it when the write lands.
  const [chosen, setChosen] = useState<{ preset: Preset; level: Level; from: string } | null>(null);
  if (chosen && chosen.from !== `${current}`) setChosen(null);
  const linkGrant = acl.grants.find((g) => g.principal_kind === "link");
  const generalGrant = acl.grants.find((g) => g.principal_kind === current);
  const savedLevel: Level = ((current === "link" ? linkGrant?.role : generalGrant?.role) as Level | undefined) ?? "view";
  const shownPreset = chosen?.preset ?? current;
  const level = chosen?.level ?? savedLevel;
  // Anyone on the web stays out of the choice for now; it shows only when a collection already has it.
  const presets = PRESETS.filter((p) => p.key !== "public" || current === "public");
  const named = acl.grants.filter((g) => g.principal_kind === "person" || g.principal_kind === "group");

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // The link is in the field; the person can copy it from there.
    }
  };
  // "Copy invite link" makes the link at the chosen role, or sets an existing link to it, and copies it.
  const inviteLink = async () => {
    if (acl.link && linkGrant?.role === linkRole) return copy(acl.link);
    const r = await act.submit({ intent: "link", role: linkRole });
    if (r?.url) await copy(r.url);
  };

  /** Changes the general access, or asks first when strangers would get in or get to edit. */
  const setGeneral = (preset: Preset, next: Level) => {
    if (preset === "public" && current !== "public") return setConfirm({ preset, level: next, text: "Anyone on the web will be able to see this collection, and search engines may index it. That is the change that cannot be unseen." });
    if (preset !== "private" && next === "edit" && savedLevel !== "edit") return setConfirm({ preset, level: next, text: preset === "link" ? "Anyone who opens the link will be able to add, change, and remove items." : "Everyone this reaches will be able to add, change, and remove items." });
    apply(preset, next);
  };
  const apply = (preset: Preset, next: Level) => {
    setChosen({ preset, level: next, from: current });
    if (preset !== current) void act.submit({ intent: "preset", preset, current });
    if (preset === "private") return;
    // The level: the link's role, or the friends' or public grant's.
    if (preset === "link") void act.submit({ intent: "link", role: next });
    else void act.submit({ intent: "grant", principal_kind: preset, role: next });
  };
  const presetMeta = PRESETS.find((p) => p.key === shownPreset)!;
  const levelWord = LEVELS.find((l) => l.key === level)!.label.toLowerCase().replace("viewer", "view").replace("commenter", "comment").replace("editor", "edit");

  return (
    <Dialog title={`Share “${collection.title}”`} onClose={onClose}>
      <act.Form className="flex gap-2" onSubmit={(e) => setTimeout(() => e.currentTarget.reset(), 0)}>
        <input type="hidden" name="intent" value="grant" />
        <input type="hidden" name="principal_kind" value="person" />
        <input className="field" name="principal_id" placeholder="Add people by handle" required pattern="[a-z0-9][a-z0-9\-]{1,30}[a-z0-9]" aria-label="Handle" />
        <select className="field !w-auto" name="role" value={addRole} aria-label="Role" onChange={(e) => setAddRole(e.target.value as (typeof ROLES)[number])}>
          {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <button className="btn btn-tonal" disabled={busy} type="submit">Add</button>
      </act.Form>

      <section className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <h3 className="title-small grow">People with access</h3>
          <button className="btn btn-outlined btn-sm" type="button" disabled={busy} onClick={() => void inviteLink()}><Icon name={copied ? "check" : "link"} />{copied ? "Copied" : `Copy invite link (${LEVELS.find((l) => l.key === linkRole)!.label.toLowerCase()})`}</button>
        </div>
        <ul className="flex flex-col">
          <li className="row-item !px-2">
            <Avatar person={collection.owner} size={28} />
            <span className="grow body-medium">{collection.owner.display_name} <span className="muted">@{collection.owner.handle}</span></span>
            <span className="body-medium muted">Owner</span>
          </li>
          {named.map((g) => {
            const p = g.principal as { handle?: string; name?: string; id?: string; display_name?: string; avatar?: string | null } | null;
            const label = p?.handle ? `@${p.handle}` : p?.name ?? "someone";
            return (
              <li key={`${g.principal_kind}-${p?.id ?? label}`} className="row-item !px-2">
                {p?.handle ? <Avatar person={{ handle: p.handle, display_name: p.display_name ?? p.handle, avatar: p.avatar ?? null }} size={28} /> : <Icon name="group" />}
                <span className="grow body-medium">{p?.display_name ? <>{p.display_name} <span className="muted">{label}</span></> : label}</span>
                <select className="field !h-9 !w-auto" value={g.role} disabled={busy} aria-label={`Role for ${label}`} onChange={(e) => void act.submit({ intent: "grant", principal_kind: g.principal_kind, principal_id: p?.id ?? "", role: e.target.value })}>
                  {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
                <button className="btn btn-icon" type="button" aria-label={`Remove ${label}`} disabled={busy} onClick={() => void act.submit({ intent: "revoke", principal_kind: g.principal_kind, principal_id: p?.id ?? "" })}><Icon name="close" /></button>
              </li>
            );
          })}
        </ul>
        {acl.link && (
          <div className="flex gap-2">
            <input className="field" readOnly value={acl.link} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" />
            <button className="btn btn-text btn-sm" type="button" disabled={busy} onClick={() => void act.submit({ intent: "link", regenerate: "1", role: linkGrant?.role ?? "view" })}>New link</button>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="title-small">General access</h3>
        <div className="general-access">
          <span className="general-access-icon"><Icon name={presetMeta.icon} /></span>
          <div className="min-w-0 grow">
            <select className="field !h-9 !w-auto" value={shownPreset} aria-label="General access" onChange={(e) => setGeneral(e.target.value as Preset, level)}>
              {presets.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
            <p className="body-small muted mt-1">{presetMeta.line(levelWord)}</p>
          </div>
          {shownPreset !== "private" && (
            <select className="field !h-9 !w-auto" value={level} aria-label="Access level" onChange={(e) => setGeneral(shownPreset, e.target.value as Level)}>
              {LEVELS.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
            </select>
          )}
        </div>
      </section>
      {act.error && <p className="body-medium text-error">{act.error}</p>}

      {confirm && (
        <Dialog title="Are you sure?" onClose={() => setConfirm(null)} actions={
          <>
            <button type="button" className="btn btn-text" onClick={() => setConfirm(null)}>Cancel</button>
            <button type="button" className="btn btn-filled" onClick={() => { apply(confirm.preset, confirm.level); setConfirm(null); }}>Confirm</button>
          </>
        }>
          <p className="body-large">{confirm.text}</p>
        </Dialog>
      )}
    </Dialog>
  );
}
