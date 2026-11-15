import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AgentInvite } from "../components/AgentInvite";
import { useAction } from "../lib/action";
import { titleHead } from "../lib/meta";
import { TYPE_OPTIONS } from "../lib/types";
import { createCollection } from "../server/collections";
import { getNewPage } from "../server/pages";

export const Route = createFileRoute("/new")({
  // ?type= preselects what the collection holds (plans/15), as a chip key.
  validateSearch: (s: Record<string, unknown>) => ({ type: typeof s.type === "string" && s.type ? s.type : undefined }),
  loader: () => getNewPage(),
  head: () => titleHead("New collection · Menagerie"),
  component: New,
});

function New() {
  const type = Route.useSearch().type ?? "";
  const { defaultVisibility, firstCollection } = Route.useLoaderData();
  const act = useAction(createCollection, { scope: ["collections", "session"] });
  const [visibility, setVisibility] = useState<string>(defaultVisibility);
  return (
    <main className="page max-w-lg">
      <h1 className="sr-only">New collection</h1>
      <act.Form className="mt-6 flex flex-col gap-5">
        <input id="title" className="field" name="title" aria-label="Name" placeholder="Name" required maxLength={80} autoFocus />
        <textarea id="description" className="field" name="description" aria-label="Description" placeholder="Description" rows={2} maxLength={280} />
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="field-label" htmlFor="kind">Layout</label>
            <select id="kind" className="field" name="kind" defaultValue="list">
              <option value="list">Collection, ordered by hand</option>
              <option value="ranked">Ranked, by comparison</option>
              <option value="setup">Setup</option>
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="visibility">Who can see it</label>
            <select id="visibility" className="field" name="visibility" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
              <option value="private">Only me</option>
              <option value="link">Anyone with the link</option>
              <option value="friends">Friends</option>
              <option value="public">Public</option>
            </select>
            {/* Once, at the first collection, beside the visibility word (#127). */}
            {firstCollection && visibility === "private" && <p className="body-small muted mt-1">Private. Share it when it's ready.</p>}
          </div>
        </div>
        <div>
          <label className="field-label" htmlFor="type">Holds</label>
          <select id="type" className="field" name="type" defaultValue={type}>
            <option value="">Anything</option>
            {TYPE_OPTIONS.map((t) => <option key={t.key} value={t.key}>{t.meta.plural}</option>)}
          </select>
        </div>
        <input id="category" className="field" name="category" aria-label="Category, for ranked collections" placeholder="Category, for ranked collections (such as coffee)" maxLength={100} />
        {firstCollection && <input type="hidden" name="first_collection" value="1" />}
        {act.error && <p className="body-medium text-error">{act.error}</p>}
        <button className="btn btn-filled self-start" type="submit" disabled={act.busy}>Create</button>
      </act.Form>
      <AgentInvite what="create" className="mt-8" />
    </main>
  );
}
