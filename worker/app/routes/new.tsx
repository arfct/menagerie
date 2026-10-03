import { Form, redirect } from "react-router";
import type { Route } from "./+types/new";
import { apiCall } from "../lib/api.server";
import type { Collection } from "../lib/types";
import { collectionPath } from "../lib/urls";

export function meta() {
  return [{ title: "New list · Collections" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = await apiCall(context, request, "/me");
  if (!me.ok) throw redirect("/login?next=/new");
  return null;
}

export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const kind = String(form.get("kind") ?? "list");
  const body: Record<string, unknown> = { title: String(form.get("title") ?? "").trim(), kind, visibility: String(form.get("visibility") ?? "private") };
  const description = String(form.get("description") ?? "").trim();
  if (description) body.description = description;
  if (kind === "ranked") {
    body.item_type = "application/ld+json";
    const category = String(form.get("category") ?? "").trim();
    if (category) body.category = category;
  }
  const res = await apiCall<Collection>(context, request, "/collections", { method: "POST", json: body });
  if (!res.ok) return { error: (res.data as unknown as { message?: string })?.message ?? "Could not create the list" };
  throw redirect(collectionPath(res.data));
}

export default function New({ actionData }: Route.ComponentProps) {
  return (
    <main className="page mx-auto max-w-lg">
      <div className="page-header"><h1 className="headline-medium">New list</h1></div>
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
            <label className="field-label" htmlFor="kind">Kind</label>
            <select id="kind" className="field" name="kind" defaultValue="list">
              <option value="list">List, ordered by hand</option>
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
          <label className="field-label" htmlFor="category">Category, for ranked lists (such as coffee)</label>
          <input id="category" className="field" name="category" maxLength={100} />
        </div>
        {actionData?.error && <p className="body-medium text-error">{actionData.error}</p>}
        <button className="btn btn-filled self-start" type="submit">Create</button>
      </Form>
    </main>
  );
}
