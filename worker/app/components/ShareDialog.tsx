import { useState, type ReactNode } from "react";
import { generalAccess, type Preset } from "../lib/access";
import { useAction } from "../lib/action";
import { ADD_PATTERN, addTarget } from "../lib/addTarget";
import { useRoot } from "../lib/session";
import type { Collection } from "../lib/types";
import { collectionWrite, type Acl } from "../server/collections";
import { Avatar } from "./Avatar";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";

// The Share dialog (plans/09, Share; plans/24), one grid so everything lines
// up: a column for avatars and icons, the words, the role, and the action.
// At the top, a line to add people by handle or email address (an address no
// account has is emailed an invite, plans/44), with Copy invite beside the
// role it grants: an invite link adds whoever opens it to the people listed.
// Then one list of who has access: the general access (private, friends,
// anyone with the link) with its level and a Copy link for the address that
// works for them, the owner, and the people added, each with a role. The
// people listed always have access; the general access adds everyone who
// fits it. Public asks once, as does granting editing to strangers.

type Level = "view" | "comment" | "edit";
type Role = Level | "admin";

const PRESETS: { key: Preset; label: string; icon: "lock" | "group" | "link" | "globe"; line: (level: string) => string }[] = [
  { key: "private", label: "Private", icon: "lock", line: () => "Only the people listed." },
  { key: "friends", label: "Friends", icon: "group", line: (l) => `The people listed, and your friends can ${l}.` },
  { key: "link", label: "Anyone with the link", icon: "link", line: (l) => `The people listed, and anyone with the link can ${l}. It is not listed anywhere.` },
  { key: "public", label: "Anyone on the web", icon: "globe", line: (l) => `The people listed, and anyone can ${l}; search engines may index it.` },
];
// One vocabulary for roles everywhere in the dialog: the verb is the role.
const ROLE_LABEL: Record<Role, string> = { view: "View", comment: "Comment", edit: "Edit", admin: "Admin" };
const ROLE_VERB: Record<Role, string> = { view: "view", comment: "comment", edit: "edit", admin: "manage" };
const ROLES: Role[] = ["view", "comment", "edit", "admin"];
const LEVELS: Level[] = ["view", "comment", "edit"];

/**
 * A choice as plain words with a chevron, as wide as the word chosen: the
 * words are drawn by a span, and the native select lies over them unseen,
 * so the menu is the platform's own.
 */
function PlainSelect<T extends string>({ value, options, onChange, label, disabled, className = "" }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string; disabled?: boolean; className?: string }) {
  return (
    <span className={`select-plain ${disabled ? "disabled" : ""} ${className}`}>
      <span className="select-plain-text">{options.find(([v]) => v === value)?.[1] ?? value}</span>
      <Icon name="down" />
      <select value={value} aria-label={label} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </span>
  );
}

const roleOptions = <T extends Role>(roles: T[]): [T, string][] => roles.map((r) => [r, ROLE_LABEL[r]]);

export function ShareDialog({ collection, acl, canonical, onClose }: { collection: Collection; acl: Acl; canonical: string; onClose: () => void }) {
  const act = useAction(collectionWrite, { extra: { collection_id: collection.id }, scope: "collections" });
  const [copied, setCopied] = useState<"invite" | "link" | null>(null);
  const [adding, setAdding] = useState("");
  // An address the viewer already has an open invite to: said here, so the same person is not emailed twice.
  const [invited, setInvited] = useState<string | null>(null);
  // The role beside the add line is what a person added gets, and what an invite link grants; a link never grants admin.
  const [addRole, setAddRole] = useState<Role>("view");
  const [confirm, setConfirm] = useState<{ preset: Preset; level: Level; text: string } | null>(null);
  // Only the owner hands the collection on (plans/09, Share), from the role of someone already listed.
  const isOwner = useRoot()?.me?.id === collection.owner.id;
  const [handOn, setHandOn] = useState<{ id: string; who: string } | null>(null);
  const busy = act.busy;
  // From the grants, not `visibility`: a link beside named people reads "custom" there, and showing that as Private undid the choice on reopen.
  const current: Preset = generalAccess(acl.grants);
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

  const copy = async (url: string, which: "invite" | "link") => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(which);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // Clipboard refused: nothing to show, and the person can try again.
    }
  };
  /** An invite link at the chosen role (capped at edit), which adds whoever opens it to the people listed. */
  const copyInvite = async () => {
    const r = await act.submit({ intent: "invite_link", role: addRole });
    if (r?.url) await copy(r.url, "invite");
  };
  /** The address that works for the general access: the link with its key, or the collection's own address for friends and the public. */
  const copyLink = async () => {
    if (shownPreset !== "link") return copy(canonical, "link");
    if (acl.link && linkGrant?.role === level) return copy(acl.link, "link");
    const r = await act.submit({ intent: "link", role: level });
    if (r?.url) await copy(r.url, "link");
  };
  const addPerson = async () => {
    const to = addTarget(adding);
    if (!to || busy) return;
    if (to.kind === "email" && acl.pending?.some((p) => p.email?.toLowerCase() === to.email)) return setInvited(to.email);
    const r = await act.submit(to.kind === "email" ? { intent: "invite", email: to.email, role: addRole } : { intent: "grant", principal_kind: "person", principal_id: to.handle, role: addRole });
    // What was typed stays when it failed, to correct.
    if (!r?.error) setAdding("");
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
        {/* Add people: the handle or address, Copy invite, the role both use, and a plus once there is someone to add. */}
        <form
          className="share-add span-all"
          onSubmit={(e) => {
            e.preventDefault();
            void addPerson();
          }}
        >
          <input className="field" value={adding} placeholder="Handle or email" pattern={ADD_PATTERN} title="A handle, like @ada, or an email address" aria-label="Add people by handle or email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => { setAdding(e.target.value); setInvited(null); }} />
          <button className="btn btn-tonal" type="button" disabled={busy} title={`Copy a link that adds whoever opens it, able to ${ROLE_VERB[addRole === "admin" ? "edit" : addRole]}`} onClick={() => void copyInvite()}>
            <Icon name={copied === "invite" ? "check" : "link"} />{copied === "invite" ? "Copied" : "Copy invite"}
          </button>
          <PlainSelect value={addRole} options={roleOptions(ROLES)} onChange={setAddRole} label="Role for the person added, and for the invite link" />
          <span className="share-add-action">{adding.trim() && <button className="btn btn-icon" type="submit" aria-label="Add" disabled={busy}><Icon name="add" /></button>}</span>
        </form>
        {invited && <p className="body-small muted span-all" role="status">{invited} is already invited. Withdraw that invite to send another.</p>}

        {label("Who has access")}
        {/* General access first: who gets in beyond the people listed, at what level, and the address that works for them. */}
        <span className="col-who general-access-icon"><Icon name={presetMeta.icon} /></span>
        <PlainSelect className="on-surface justify-self-start" value={shownPreset} options={presets.map((p) => [p.key, p.label] as [Preset, string])} onChange={(p) => setGeneral(p, level)} label="General access" />
        <span className="col-role">{shownPreset !== "private" && <PlainSelect value={level} options={roleOptions(LEVELS)} label="Access level" onChange={(next) => setGeneral(shownPreset, next)} />}</span>
        <span className="col-action">
          {shownPreset !== "private" && (
            <button className="btn btn-icon" type="button" disabled={busy} aria-label={copied === "link" ? "Copied" : "Copy link"} title={copied === "link" ? "Copied" : "Copy link"} onClick={() => void copyLink()}>
              <Icon name={copied === "link" ? "check" : "copy"} />
            </button>
          )}
        </span>

        <span className="col-who"><Avatar person={collection.owner} size={28} /></span>
        <span className="body-medium min-w-0 truncate">{collection.owner.display_name} <span className="muted">@{collection.owner.handle}</span></span>
        <span className="col-role body-medium muted select-plain static">Owner</span>
        <span className="col-action" />
        {named.map((g) => {
          const p = g.principal as { handle?: string; name?: string; id?: string; display_name?: string; avatar?: string | null } | null;
          const who = p?.handle ? `@${p.handle}` : p?.name ?? "someone";
          return [
            <span key={`${who}-a`} className={p?.handle ? "col-who" : "col-who general-access-icon"}>{p?.handle ? <Avatar person={{ handle: p.handle, display_name: p.display_name ?? p.handle, avatar: p.avatar ?? null }} size={28} /> : <Icon name="group" />}</span>,
            <span key={`${who}-n`} className="body-medium min-w-0 truncate">{p?.display_name ? <>{p.display_name} <span className="muted">{who}</span></> : who}</span>,
            <span key={`${who}-r`} className="col-role"><PlainSelect<Role | "owner"> value={g.role as Role} options={isOwner && g.principal_kind === "person" && p?.id ? [...roleOptions(ROLES), ["owner", "Owner"]] : roleOptions(ROLES)} label={`Role for ${who}`} disabled={busy} onChange={(role) => (role === "owner" ? setHandOn({ id: p!.id!, who: p?.display_name || who }) : void act.submit({ intent: "grant", principal_kind: g.principal_kind, principal_id: p?.id ?? "", role }))} /></span>,
            <span key={`${who}-x`} className="col-action"><button className="btn btn-icon" type="button" aria-label={`Remove ${who}`} disabled={busy} onClick={() => void act.submit({ intent: "revoke", principal_kind: g.principal_kind, principal_id: p?.id ?? "" })}><Icon name="close" /></button></span>,
          ];
        })}

        {/* Email invites not yet claimed (plans/26): listed with the people, and withdrawable. The address shows only on invites the viewer sent (plans/44). */}
        {(acl.pending ?? []).map((p) => {
          const label = p.invited_by ? `Invited by ${p.invited_by.display_name}` : "Invited";
          return [
            <span key={`${p.id}-a`} className="col-who general-access-icon"><Icon name="person" /></span>,
            <span key={`${p.id}-n`} className="body-medium min-w-0 truncate">{p.email ? <>{p.email} <span className="muted">invited</span></> : <span className="muted">{label}</span>}</span>,
            <span key={`${p.id}-r`} className="col-role body-medium muted select-plain static">{ROLE_LABEL[p.role as Role]}</span>,
            <span key={`${p.id}-x`} className="col-action"><button className="btn btn-icon" type="button" aria-label={p.email ? `Withdraw the invite to ${p.email}` : `Withdraw an invite ${p.invited_by?.display_name ?? "someone"} sent`} disabled={busy} onClick={() => void act.submit({ intent: "withdraw_invite", invite_id: p.id })}><Icon name="close" /></button></span>,
          ];
        })}

        <p className="body-small muted span-all share-line">{presetMeta.line(ROLE_VERB[level])}</p>

        {/* Open requests for access (plans/26): approve at the role asked for, or decline. */}
        {(acl.requests ?? []).length > 0 && label("Asked for access")}
        {(acl.requests ?? []).map((q) => [
          <span key={`${q.id}-a`} className="col-who"><Avatar person={q.requester} size={28} /></span>,
          <span key={`${q.id}-n`} className="body-medium min-w-0 truncate">{q.requester.display_name} <span className="muted">asks to {ROLE_VERB[q.role as Role]}</span></span>,
          <span key={`${q.id}-r`} className="col-role"><button className="btn btn-tonal btn-sm" type="button" disabled={busy} onClick={() => void act.submit({ intent: "resolve_request", request_id: q.id, decision: "granted" })}>Approve</button></span>,
          <span key={`${q.id}-x`} className="col-action"><button className="btn btn-icon" type="button" aria-label={`Decline ${q.requester.display_name}`} disabled={busy} onClick={() => void act.submit({ intent: "resolve_request", request_id: q.id, decision: "denied" })}><Icon name="close" /></button></span>,
        ])}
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
      {handOn && (
        <Dialog title={`Make ${handOn.who} the owner?`} onClose={() => setHandOn(null)} actions={
          <>
            <button type="button" className="btn btn-text" onClick={() => setHandOn(null)}>Cancel</button>
            <button type="button" className="btn btn-filled" disabled={busy} onClick={() => { void act.submit({ intent: "transfer", person_id: handOn.id }); setHandOn(null); }}>Make owner</button>
          </>
        }>
          <p className="body-large">The collection moves to their profile and its address changes; the old address keeps working. You stay on as admin.</p>
        </Dialog>
      )}
    </Dialog>
  );
}
