import { useState, type ReactNode } from "react";
import { useAction } from "../lib/action";
import type { Collection, Grant } from "../lib/types";
import { collectionWrite } from "../server/collections";
import { Avatar } from "./Avatar";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";

// The Share dialog (plans/09, Share), one grid so everything lines up: a
// column for avatars and icons, the words, the role, and the action. A
// line to add people at the top, the invite link under it, the people with
// access with their roles, and at the foot the general access as a choice
// (private, friends, anyone with the link) with the level it grants. The
// people listed always have access; the general access adds everyone who
// fits it. Public asks once, as does granting editing to strangers.

interface Acl { grants: Grant[]; link: string | null }
type Preset = "private" | "friends" | "link" | "public";
type Level = "view" | "comment" | "edit";
type Role = Level | "admin";

const PRESETS: { key: Preset; label: string; icon: "lock" | "group" | "link" | "globe"; line: (level: string) => string }[] = [
  { key: "private", label: "Private", icon: "lock", line: () => "Only the people listed above." },
  { key: "friends", label: "Friends", icon: "group", line: (l) => `The people listed above, and your friends can ${l}.` },
  { key: "link", label: "Anyone with the link", icon: "link", line: (l) => `The people listed above, and anyone with the link can ${l}. It is not listed anywhere.` },
  { key: "public", label: "Anyone on the web", icon: "globe", line: (l) => `The people listed above, and anyone can ${l}; search engines may index it.` },
];
// One vocabulary for roles everywhere in the dialog.
const ROLE_LABEL: Record<Role, string> = { view: "Viewer", comment: "Commenter", edit: "Editor", admin: "Admin" };
const ROLE_VERB: Record<Role, string> = { view: "view", comment: "comment", edit: "edit", admin: "manage" };
const ROLES: Role[] = ["view", "comment", "edit", "admin"];
const LEVELS: Level[] = ["view", "comment", "edit"];

/** A role as plain words with a chevron. */
function RoleSelect<T extends Role>({ value, options, onChange, label, disabled }: { value: T; options: T[]; onChange: (v: T) => void; label: string; disabled?: boolean }) {
  return (
    <span className="select-plain">
      <select value={value} aria-label={label} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
      </select>
      <Icon name="down" />
    </span>
  );
}

export function ShareDialog({ collection, acl, onClose }: { collection: Collection; acl: Acl; onClose: () => void }) {
  const act = useAction(collectionWrite, { extra: { collection_id: collection.id }, scope: "collections" });
  const [copied, setCopied] = useState(false);
  const [handle, setHandle] = useState("");
  // The role chosen beside the add line is what an invite link grants too; a link never grants admin.
  const [addRole, setAddRole] = useState<Role>("view");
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
      // The link is in the box; the person can copy it from there.
    }
  };
  // Copy makes the link at the chosen role, or sets an existing link to it, and copies it.
  const inviteLink = async () => {
    if (acl.link && linkGrant?.role === linkRole) return copy(acl.link);
    const r = await act.submit({ intent: "link", role: linkRole });
    if (r?.url) await copy(r.url);
  };
  const addPerson = () => {
    const h = handle.trim().replace(/^@/, "");
    if (!h) return;
    void act.submit({ intent: "grant", principal_kind: "person", principal_id: h, role: addRole });
    setHandle("");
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

  const label = (text: ReactNode) => <h3 className="title-small span-all share-label">{text}</h3>;

  return (
    <Dialog title={`Share “${collection.title}”`} onClose={onClose}>
      <div className="share-grid">
        {/* Add people: the handle, the role, and a plus once there is someone to add. */}
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            addPerson();
          }}
        >
          <input className="field span-main" value={handle} placeholder="Add people by handle" pattern="@?[a-z0-9][a-z0-9\-]{1,30}[a-z0-9]" aria-label="Handle" autoComplete="off" onChange={(e) => setHandle(e.target.value)} />
          <span className="col-role"><RoleSelect value={addRole} options={ROLES} onChange={setAddRole} label="Role for the person added, and for the invite link" /></span>
          <span className="col-action">{handle.trim() && <button className="btn btn-icon" type="submit" aria-label="Add" disabled={busy}><Icon name="add" /></button>}</span>
        </form>

        {/* The invite link, right under: copy makes it at the chosen role; renew replaces it. */}
        <div className="link-box span-main">
          <input readOnly value={acl.link ?? ""} placeholder="Invite link" aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
          <button className="btn btn-icon" type="button" aria-label={copied ? "Copied" : "Copy invite link"} title={copied ? "Copied" : "Copy invite link"} disabled={busy} onClick={() => void inviteLink()}><Icon name={copied ? "check" : "copy"} /></button>
          {acl.link && <button className="btn btn-icon" type="button" aria-label="New link" title="New link" disabled={busy} onClick={() => void act.submit({ intent: "link", regenerate: "1", role: linkGrant?.role ?? linkRole })}><Icon name="refresh" /></button>}
        </div>
        <span className="col-role body-small muted">{acl.link ? `${ROLE_LABEL[(linkGrant?.role as Role | undefined) ?? "view"]} link` : ""}</span>

        {label("People with access")}
        <Avatar person={collection.owner} size={28} />
        <span className="body-medium min-w-0 truncate">{collection.owner.display_name} <span className="muted">@{collection.owner.handle}</span></span>
        <span className="col-role body-medium muted select-plain static">Owner</span>
        {named.map((g) => {
          const p = g.principal as { handle?: string; name?: string; id?: string; display_name?: string; avatar?: string | null } | null;
          const who = p?.handle ? `@${p.handle}` : p?.name ?? "someone";
          return [
            p?.handle ? <Avatar key={`${who}-a`} person={{ handle: p.handle, display_name: p.display_name ?? p.handle, avatar: p.avatar ?? null }} size={28} /> : <span key={`${who}-a`} className="general-access-icon"><Icon name="group" /></span>,
            <span key={`${who}-n`} className="body-medium min-w-0 truncate">{p?.display_name ? <>{p.display_name} <span className="muted">{who}</span></> : who}</span>,
            <span key={`${who}-r`} className="col-role"><RoleSelect value={g.role as Role} options={ROLES} label={`Role for ${who}`} disabled={busy} onChange={(role) => void act.submit({ intent: "grant", principal_kind: g.principal_kind, principal_id: p?.id ?? "", role })} /></span>,
            <span key={`${who}-x`} className="col-action"><button className="btn btn-icon" type="button" aria-label={`Remove ${who}`} disabled={busy} onClick={() => void act.submit({ intent: "revoke", principal_kind: g.principal_kind, principal_id: p?.id ?? "" })}><Icon name="close" /></button></span>,
          ];
        })}

        {label("General access")}
        <span className="general-access-icon"><Icon name={presetMeta.icon} /></span>
        <div className="min-w-0">
          <span className="select-plain on-surface">
            <select value={shownPreset} aria-label="General access" onChange={(e) => setGeneral(e.target.value as Preset, level)}>
              {presets.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
            <Icon name="down" />
          </span>
          <p className="body-small muted">{presetMeta.line(ROLE_VERB[level])}</p>
        </div>
        <span className="col-role">{shownPreset !== "private" && <RoleSelect value={level} options={LEVELS} label="Access level" onChange={(next) => setGeneral(shownPreset, next)} />}</span>
      </div>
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
