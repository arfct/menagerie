import { useFetcher } from "react-router";
import type { Status } from "../lib/types";
import { STATUS_LABEL } from "../lib/types";

export function StatusButtons({ entityId, status, statuses = ["been", "want", "recommend"] }: { entityId: string; status: Status | null; statuses?: Status[] }) {
  const fetcher = useFetcher();
  const pending = fetcher.formData?.get("status");
  const current = (pending !== undefined && pending !== null ? (pending === "" ? null : (pending as Status)) : status) ?? null;
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Status">
      {statuses.map((s) => (
        <fetcher.Form key={s} method="post" action={`/e/${entityId}`}>
          <input type="hidden" name="intent" value="status" />
          <input type="hidden" name="status" value={current === s ? "" : s} />
          <button className="btn btn-sm" type="submit" aria-pressed={current === s}>{STATUS_LABEL[s]}</button>
        </fetcher.Form>
      ))}
    </div>
  );
}
