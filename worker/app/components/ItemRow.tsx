import { Link } from "react-router";
import type { Item } from "../lib/types";
import { STATUS_LABEL, typeLabel } from "../lib/types";

export function ItemRow({ item, showAdder, children }: { item: Item; showAdder?: boolean; children?: React.ReactNode }) {
  const e = item.entity;
  return (
    <li className="card flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:gap-4">
      <div className="min-w-0 grow">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/e/${e.id}`} className="font-medium no-underline hover:underline">{e.title ?? typeLabel(e)}</Link>
          <span className="badge">{typeLabel(e)}</span>
          {item.status && <span className="badge">{STATUS_LABEL[item.status]}</span>}
          {typeof item.score === "number" && <span className="badge">{item.score.toFixed(1)}</span>}
        </div>
        {item.note && <p className="mt-1 text-sm">{item.note}</p>}
        {showAdder && (
          <p className="mt-1 text-xs muted">
            added by <Link to={`/p/${item.added_by.handle}`}>@{item.added_by.handle}</Link>
            {item.via ? ` via ${item.via}` : ""}
          </p>
        )}
      </div>
      {children && <div className="flex shrink-0 flex-wrap gap-2">{children}</div>}
    </li>
  );
}
