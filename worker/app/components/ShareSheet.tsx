import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import type { Collection, Grant } from "../lib/types";

// One screen, same everywhere (distillation, Sharing surfaces): copy link,
// add people or groups with a role, toggle friends and public presets.
// Every button is one API call through the collection route's action.

interface Acl { grants: Grant[]; link: string | null }

export function ShareSheet({ collection, acl, onClose }: { collection: Collection; acl: Acl; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const fetcher = useFetcher();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    const close = () => onClose();
    d?.addEventListener("close", close);
    return () => d?.removeEventListener("close", close);
  }, [onClose]);

  const has = (kind: string) => acl.grants.some((g) => g.principal_kind === kind);
  const busy = fetcher.state !== "idle";
  const act = (intent: string, extra: Record<string, string> = {}) => fetcher.submit({ intent, ...extra }, { method: "post" });

  return (
    <dialog ref={ref} aria-label="Share">
      <div className="flex flex-col gap-4 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Share “{collection.title}”</h2>
          <button className="btn btn-sm" onClick={() => ref.current?.close()} type="button">Close</button>
        </div>

        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Link</h3>
          {acl.link ? (
            <div className="flex gap-2">
              <input className="input" readOnly value={acl.link} onFocus={(e) => e.currentTarget.select()} />
              <button className="btn" type="button" onClick={async () => { await navigator.clipboard.writeText(acl.link!); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copied" : "Copy"}</button>
            </div>
          ) : (
            <p className="text-sm muted">Anyone with the link can view.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {acl.link ? (
              <>
                <button className="btn btn-sm" disabled={busy} type="button" onClick={() => act("link", { regenerate: "1" })}>Regenerate</button>
                <button className="btn btn-sm btn-danger" disabled={busy} type="button" onClick={() => act("revoke_link")}>Turn off link</button>
              </>
            ) : (
              <button className="btn btn-sm btn-primary" disabled={busy} type="button" onClick={() => act("link")}>Create link</button>
            )}
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Presets</h3>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-sm" aria-pressed={has("friends")} disabled={busy} type="button" onClick={() => act(has("friends") ? "revoke" : "grant", { principal_kind: "friends", role: "view" })}>Friends can view</button>
            <button className="btn btn-sm" aria-pressed={has("public")} disabled={busy} type="button" onClick={() => act(has("public") ? "revoke" : "grant", { principal_kind: "public", role: "view" })}>Public</button>
          </div>
          {has("public") && <p className="text-xs muted">Public lists are indexable at their canonical URL.</p>}
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">People</h3>
          <fetcher.Form method="post" className="flex gap-2" onSubmit={() => setTimeout(() => (document.getElementById("share-handle") as HTMLInputElement | null)?.form?.reset(), 0)}>
            <input type="hidden" name="intent" value="grant" />
            <input type="hidden" name="principal_kind" value="person" />
            <input id="share-handle" className="input" name="principal_id" placeholder="handle" required pattern="[a-z0-9][a-z0-9\-]{1,30}[a-z0-9]" />
            <select className="input" name="role" defaultValue="view" style={{ width: "auto" }}>
              <option value="view">view</option>
              <option value="comment">comment</option>
              <option value="edit">edit</option>
              <option value="admin">admin</option>
            </select>
            <button className="btn" disabled={busy} type="submit">Add</button>
          </fetcher.Form>
          <ul className="flex flex-col gap-1 text-sm">
            {acl.grants.filter((g) => g.principal_kind === "person" || g.principal_kind === "group").map((g) => {
              const p = g.principal as { handle?: string; name?: string; id?: string } | null;
              const label = p?.handle ? `@${p.handle}` : p?.name ?? "someone";
              return (
                <li key={`${g.principal_kind}-${p?.id ?? label}`} className="flex items-center justify-between">
                  <span>{label} <span className="muted">{g.role}</span></span>
                  <button className="btn btn-sm" disabled={busy} type="button" onClick={() => act("revoke", { principal_kind: g.principal_kind, principal_id: p?.id ?? "" })}>Remove</button>
                </li>
              );
            })}
          </ul>
        </section>
        {fetcher.data && (fetcher.data as { error?: string }).error && <p className="text-sm" style={{ color: "var(--danger)" }}>{(fetcher.data as { error: string }).error}</p>}
      </div>
    </dialog>
  );
}
