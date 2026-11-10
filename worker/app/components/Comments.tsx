import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { timeAgo } from "../lib/format";
import { Link } from "../lib/nav";
import { afterWrite } from "../lib/queries";
import type { Comment } from "../lib/types";
import { Heart } from "./Heart";

// A thread of comments in the margin voice (plans/22): on an item in a
// collection, or on the collection itself. One level deep: replies sit
// under the comment they answer, and a reply to a reply joins the same
// thread saying whom it answered. Likes are a star with a count.

const EDIT_WINDOW_MS = 15 * 60_000;

interface ThreadProps {
  collectionId: string;
  /** The item's thread; without it, the collection's. */
  itemId?: string;
  token?: string | null;
  canComment: boolean;
  admin: boolean;
  viewerId: string | null;
  /** Called with the thread's size whenever it is known, for a count elsewhere. */
  onCount?: (n: number) => void;
}

const json = (r: Response) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))));
/** The thread on one target, oldest first. */
async function fetchThread(collectionId: string, itemId: string | undefined, token: string | null | undefined): Promise<Comment[]> {
  const q = new URLSearchParams();
  if (itemId) q.set("item_id", itemId);
  if (token) q.set("token", token);
  const data = (await call("GET", `/collections/${collectionId}/comments${q.size ? `?${q}` : ""}`).then(json)) as { collection: Comment[]; items: Record<string, Comment[]> };
  return itemId ? (data.items[itemId] ?? []) : data.collection;
}

const call = (method: string, path: string, body?: unknown) =>
  fetch(`/api${path}`, { method, credentials: "same-origin", headers: body === undefined ? undefined : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

export function Thread({ collectionId, itemId, token, canComment, admin, viewerId, onCount }: ThreadProps) {
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [editing, setEditing] = useState<Comment | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();
  const queryClient = useQueryClient();
  // When the thread opened: the edit window is judged from here, and the server has the last word.
  const [opened] = useState(() => Date.now());

  const load = () =>
    fetchThread(collectionId, itemId, token)
      .then((list) => {
        setComments(list);
        onCount?.(list.length);
      })
      .catch(() => setFailed(true));
  useEffect(() => {
    // The thread belongs to one target; it reloads when that changes.
    let cancelled = false;
    fetchThread(collectionId, itemId, token)
      .then((list) => {
        if (cancelled) return;
        setComments(list);
        onCount?.(list.length);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
    // onCount is a stable setter from the caller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collectionId, itemId, token]);

  /** After a write: the thread again, and the counts that ride on items and collections. */
  const changed = async () => {
    await load();
    void afterWrite(queryClient, router, "items");
  };

  const submit = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    try {
      if (editing) await call("PATCH", `/comments/${editing.id}`, { body });
      else await call("POST", "/comments", { target_kind: itemId ? "item" : "collection", target_id: itemId ?? collectionId, body, ...(replyTo ? { parent_id: replyTo.id } : {}) });
      setText("");
      setReplyTo(null);
      setEditing(null);
      await changed();
    } finally {
      setBusy(false);
    }
  };
  const remove = async (c: Comment) => {
    await call("DELETE", `/comments/${c.id}`);
    await changed();
  };
  const startReply = (c: Comment) => {
    setEditing(null);
    setReplyTo(c);
    field.current?.focus();
  };
  const startEdit = (c: Comment) => {
    setReplyTo(null);
    setEditing(c);
    setText(c.body);
    field.current?.focus();
  };

  if (failed) return <p className="body-small muted">Could not load the comments.</p>;
  if (!comments) return <p className="body-small muted" aria-busy>Loading…</p>;
  const roots = comments.filter((c) => !c.parent_id);
  const replies = new Map<string, Comment[]>();
  for (const c of comments) if (c.parent_id) replies.set(c.parent_id, [...(replies.get(c.parent_id) ?? []), c]);
  const byId = new Map(comments.map((c) => [c.id, c]));
  const canEdit = (c: Comment) => Boolean(viewerId && c.author?.id === viewerId && !c.deleted && opened - Date.parse(c.created_at) < EDIT_WINDOW_MS);
  const canDelete = (c: Comment) => Boolean(viewerId && !c.deleted && (admin || c.author?.id === viewerId));

  const one = (c: Comment, reply = false) => (
    <article key={c.id} className={`comment ${reply ? "comment-reply" : ""}`}>
      <div className="type-label truncate">
        {c.deleted ? "removed" : c.author ? <Link to={`/@${c.author.handle}`} className="hover:text-primary">@{c.author.handle}</Link> : "someone"}
        {c.via ? ` via ${c.via}` : ""}
        {c.reply_to && byId.get(c.reply_to)?.author ? ` · replying to @${byId.get(c.reply_to)!.author!.handle}` : ""}
        {` · ${timeAgo(c.created_at)}`}
        {c.edited_at ? " · edited" : ""}
      </div>
      {c.deleted ? <p className="margin-note small muted">Comment removed.</p> : <p className="margin-note medium whitespace-pre-wrap">{c.body}</p>}
      {!c.deleted && (
        <div className="comment-actions">
          <Heart collectionId={collectionId} target={{ comment: c.id }} reactions={c.reactions} canReact={canComment} variant="comment" />
          {canComment && <button type="button" className="comment-action" onClick={() => startReply(c)}>Reply</button>}
          {canEdit(c) && <button type="button" className="comment-action" onClick={() => startEdit(c)}>Edit</button>}
          {canDelete(c) && <button type="button" className="comment-action" onClick={() => void remove(c)}>Delete</button>}
        </div>
      )}
    </article>
  );

  return (
    <div className="thread">
      {roots.map((r) => (
        <div key={r.id}>
          {one(r)}
          {(replies.get(r.id) ?? []).map((c) => one(c, true))}
        </div>
      ))}
      {canComment && (
        <form
          className="comment-compose"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {(replyTo || editing) && (
            <div className="type-label flex items-center gap-2">
              {editing ? "Editing" : `Replying to ${replyTo?.author ? `@${replyTo.author.handle}` : "a comment"}`}
              <button type="button" className="comment-action" onClick={() => { setReplyTo(null); setEditing(null); setText(""); }}>Cancel</button>
            </div>
          )}
          <textarea
            ref={field}
            className="field margin-note medium comment-field"
            rows={2}
            maxLength={2000}
            placeholder={itemId ? "A remark on this, here" : "A remark on this collection"}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void submit();
              }
            }}
          />
          <div className="flex justify-end">
            <button type="submit" className="btn btn-tonal btn-sm" disabled={busy || !text.trim()}>{editing ? "Save" : replyTo ? "Reply" : "Comment"}</button>
          </div>
        </form>
      )}
      {!canComment && comments.length === 0 && <p className="body-small muted">No comments yet.</p>}
    </div>
  );
}
