import { useFetcher } from "react-router";
import type { CollectionSummary } from "../lib/types";

export function AddToList({ entityId, collections }: { entityId: string; collections: CollectionSummary[] }) {
  const fetcher = useFetcher();
  const editable = collections.filter((c) => c.role === "edit" || c.role === "admin");
  return (
    <fetcher.Form method="post" action={`/e/${entityId}`} className="flex flex-wrap gap-2">
      <input type="hidden" name="intent" value="add" />
      <select className="input" name="collection_id" style={{ width: "auto" }} defaultValue="" required>
        <option value="" disabled>Add to list…</option>
        {editable.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        <option value="__new__">New list…</option>
      </select>
      <button className="btn" type="submit" disabled={fetcher.state !== "idle"}>Add</button>
      {fetcher.data && (fetcher.data as { message?: string }).message && <span className="text-sm muted self-center">{(fetcher.data as { message: string }).message}</span>}
    </fetcher.Form>
  );
}
