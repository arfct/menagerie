import { useState } from "react";
import { useAction } from "../lib/action";
import { markWordsFor, NO_MARKS, type Entity, type Marks } from "../lib/types";
import { entityWrite } from "../server/entities";
import { Icon } from "./Icon";
import { Menu, MenuItem } from "./Menu";

// Where you stand with a thing (plans/25): the type's marks as toggles, each
// on or off by itself, in the type's words: [○ Read] [Want to read] [Own],
// an icon each (the circle fills when done), the same quiet shape as the
// rest of the item's action row.
// Done a second time asks first and counts it. Who sees marks is set once,
// in Settings; a thing kept private from before shows a lock that hands it
// back to that setting. The heart lives with the tags; it is the like mark.

export function MarkToggles({ entity, marks: given, fromItemId = null }: { entity: Pick<Entity, "id" | "media_type" | "subtype">; marks: Marks | null; /** The item the thing is marked from, so Saved credits whoever added it (plans/37). */ fromItemId?: string | null }) {
  const act = useAction(entityWrite, { extra: { entity_id: entity.id, ...(fromItemId ? { from_item_id: fromItemId } : {}) }, scope: "status" });
  const words = markWordsFor(entity);
  // What the list says wins over what was shown while a write was in flight.
  const [marks, setMarks] = useState<Marks>(given ?? NO_MARKS);
  const [seen, setSeen] = useState(given);
  if (seen !== given) {
    setSeen(given);
    setMarks(given ?? NO_MARKS);
  }
  const set = async (change: Partial<Record<"want" | "done" | "own" | "private", boolean>>) => {
    const fields: Record<string, string> = { intent: "marks" };
    for (const [k, v] of Object.entries(change)) fields[k] = v ? "1" : "0";
    // Shown at once, the way the server will answer: done clears want unless want comes with it.
    setMarks((m) => ({
      ...m,
      ...(change.want !== undefined ? { want: change.want } : {}),
      ...(change.own !== undefined ? { own: change.own } : {}),
      ...(change.private !== undefined ? { private: change.private } : {}),
      ...(change.done === true ? { done: { times: (m.done?.times ?? 0) + 1, last_at: new Date().toISOString() }, want: change.want ?? false } : {}),
      ...(change.done === false ? { done: null } : {}),
    }));
    const r = await act.submit(fields);
    if (r?.marks) setMarks(r.marks);
  };
  if (!words.want && !words.done && !words.own) return null;
  const doneLabel = words.done ? `${words.done.label}${marks.done && marks.done.times > 1 ? ` · ${marks.done.times}×` : ""}` : "";
  return (
    <div className="mark-row" role="group" aria-label="Your marks">
      {words.done && (marks.done ? (
        <Menu trigger={<><Icon name="check-circle" />{doneLabel}</>} label={doneLabel} triggerClassName="btn item-action" align="end">
          <MenuItem icon="refresh" onClick={() => void set({ done: true })}>{words.done.label} again</MenuItem>
          <MenuItem icon="close" onClick={() => void set({ done: false })}>Not {words.done.label.toLowerCase()}</MenuItem>
        </Menu>
      ) : (
        <button type="button" className="btn item-action" aria-pressed={false} disabled={act.busy} onClick={() => void set({ done: true })}><Icon name="circle" />{words.done.label}</button>
      ))}
      {words.want && (
        <button type="button" className="btn item-action" aria-pressed={marks.want} disabled={act.busy} onClick={() => void set({ want: !marks.want })}>
          <Icon name="bookmark" />{marks.done ? words.want.again : words.want.label}
        </button>
      )}
      {words.own && (
        <button type="button" className="btn item-action" aria-pressed={marks.own} disabled={act.busy} onClick={() => void set({ own: !marks.own })}>
          <Icon name="home" />{words.own.label}
        </button>
      )}
      {marks.private && (
        <button type="button" className="btn btn-icon mark-lock" aria-pressed title="Only you see your marks on this. Tap to follow your setting." aria-label="Marks on this are yours only; follow your setting instead" disabled={act.busy} onClick={() => void set({ private: false })}>
          <Icon name="lock" />
        </button>
      )}
    </div>
  );
}
