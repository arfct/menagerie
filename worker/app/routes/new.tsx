import { Form, redirect } from "react-router";
import type { Route } from "./+types/new";
import { apiCall } from "../lib/api.server";
import type { Collection } from "../lib/types";

export function meta() {
  return [{ title: "New list" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = await apiCall(context, request, "/me");
  if (!me.ok) throw redirect("/login?next=/new");
  return null;
}

export async function action({ request, context }: Route.ActionArgs) {
  const form = await request.formData();
  const kind = String(form.get("kind") ?? "list");
  const body: Record<string, unknown> = {
    title: String(form.get("title") ?? "").trim(),
    kind,
    visibility: String(form.get("visibility") ?? "private"),
  };
  const description = String(form.get("description") ?? "").trim();
  if (description) body.description = description;
  if (kind === "ranked") {
    body.item_type = "application/ld+json";
    const category = String(form.get("category") ?? "").trim();
    if (category) body.category = category;
  }
  const res = await apiCall<Collection>(context, request, "/collections", { method: "POST", json: body });
  if (!res.ok) return { error: (res.data as unknown as { message?: string })?.message ?? "Could not create the list" };
  throw redirect(`/c/${res.data.id}`);
}

export default function New({ actionData }: Route.ComponentProps) {
  return (
    <main className="mx-auto max-w-lg px-4 py-6">
      <h1 className="mb-4 text-xl font-semibold">New list</h1>
      <Form method="post" className="card flex flex-col gap-3 p-4">
        <label className="text-sm" htmlFor="title">Title</label>
        <input id="title" className="input" name="title" required maxLength={200} autoFocus />
        <label className="text-sm" htmlFor="description">Description</label>
        <textarea id="description" className="input" name="description" rows={2} maxLength={5000} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="text-sm" htmlFor="kind">Kind</label>
            <select id="kind" className="input" name="kind" defaultValue="list">
              <option value="list">List, ordered by hand</option>
              <option value="ranked">Ranked, by comparison</option>
              <option value="setup">Setup</option>
            </select>
          </div>
          <div>
            <label className="text-sm" htmlFor="visibility">Who can see it</label>
            <select id="visibility" className="input" name="visibility" defaultValue="link">
              <option value="private">Only me</option>
              <option value="link">Anyone with the link</option>
              <option value="friends">Friends</option>
              <option value="public">Public</option>
            </select>
          </div>
        </div>
        <label className="text-sm" htmlFor="category">Category, for ranked lists (such as coffee)</label>
        <input id="category" className="input" name="category" maxLength={100} />
        {actionData?.error && <p className="text-sm" style={{ color: "var(--danger)" }}>{actionData.error}</p>}
        <button className="btn btn-primary self-start" type="submit">Create</button>
      </Form>
    </main>
  );
}
