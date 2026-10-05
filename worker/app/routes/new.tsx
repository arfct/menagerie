import { Form, redirect } from "react-router";
import type { Route } from "./+types/new";
import { apiCall } from "../lib/api.server";
import { TYPE_OPTIONS, typeFromKey, type Collection } from "../lib/types";
import { collectionPath } from "../lib/urls";

export function meta() {
  return [{ title: "New collection · Menagerie" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = await apiCall(context, request, "/me");
  if (!me.ok) throw redirect("/login?next=/new");
  // ?type= preselects what the collection holds (plans/15), as a chip key.
  return { type: new URL(request.url).searchParams.get("type") ?? "" };
}

export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const kind = String(form.get("kind") ?? "list");
  const body: Record<string, unknown> = { title: String(form.get("title") ?? "").trim(), kind, visibility: String(form.get("visibility") ?? "private") };
  const description = String(form.get("description") ?? "").trim();
  if (description) body.description = description;
  const type = typeFromKey(String(form.get("type") ?? ""));
  if (type) {
    body.item_type = type.media_type;
    if (type.subtype) body.item_subtype = type.subtype;
  }
  if (kind === "ranked") {
    body.item_type ??= "application/ld+json";
    const category = String(form.get("category") ?? "").trim();
    if (category) body.category = category;
  }
  const res = await apiCall<Collection>(context, request, "/collections", { method: "POST", json: body });
  if (!res.ok) return { error: (res.data as unknown as { message?: string })?.message ?? "Could not create the collection" };
  throw redirect(collectionPath(res.data));
}

export default function New({ actionData, loaderData }: Route.ComponentProps) {
  return (
    <main className="page max-w-lg">
      <h1 className="sr-only">New collection</h1>
      <Form method="post" className="mt-6 flex flex-col gap-5">
        <div>
          <label className="field-label" htmlFor="title">Name</label>
          <input id="title" className="field" name="title" required maxLength={80} autoFocus />
        </div>
        <div>
          <label className="field-label" htmlFor="description">Description</label>
          <textarea id="description" className="field" name="description" rows={2} maxLength={280} />
        </div>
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
            <select id="visibility" className="field" name="visibility" defaultValue="private">
              <option value="private">Only me</option>
              <option value="link">Anyone with the link</option>
              <option value="friends">Friends</option>
              <option value="public">Public</option>
            </select>
          </div>
        </div>
        <div>
          <label className="field-label" htmlFor="type">Holds</label>
          <select id="type" className="field" name="type" defaultValue={loaderData.type}>
            <option value="">Anything</option>
            {TYPE_OPTIONS.map((t) => <option key={t.key} value={t.key}>{t.meta.plural}</option>)}
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="category">Category, for ranked collections (such as coffee)</label>
          <input id="category" className="field" name="category" maxLength={100} />
        </div>
        {actionData?.error && <p className="body-medium text-error">{actionData.error}</p>}
        <button className="btn btn-filled self-start" type="submit">Create</button>
      </Form>
    </main>
  );
}
