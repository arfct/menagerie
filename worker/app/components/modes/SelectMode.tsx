import { useState } from "react";
import { useAction } from "../../lib/action";
import { plural } from "../../lib/format";
import { collectionWrite } from "../../server/collections";
import { Dialog } from "../Dialog";
import { Icon } from "../Icon";
import { Menu, MenuItem } from "../Menu";
import { useCollectionContext } from "./context";

// Select mode (plans/10, Structure): Select all, Add to, Move to, Remove.
export function SelectMode() {
  const ctx = useCollectionContext();
  const act = useAction(collectionWrite, { extra: { collection_id: ctx.data.collection.id }, scope: "items" });
  const [confirmRemove, setConfirmRemove] = useState(false);
  const { selected, setSelected, items, data } = ctx;
  const all = selected.size === items.length && items.length > 0;
  const targets = ctx.collections.filter((c) => (c.role === "admin" || c.role === "edit") && c.id !== data.collection.id);
  const ids = [...selected];
  const entityIds = items.filter((i) => selected.has(i.id)).map((i) => i.entity.id);
  const submit = (fields: Record<string, string | string[]>) => {
    void act.submit(fields);
    setSelected(new Set());
  };
  return (
    <div className="mode-bar -mx-4 sm:-mx-6">
      <button type="button" className="btn btn-icon" aria-label="Done" onClick={ctx.close}><Icon name="close" /></button>
      <span className="title-medium grow">{selected.size ? `${selected.size} selected` : "Select items"}</span>
      <button type="button" className="btn btn-text" onClick={() => setSelected(all ? new Set() : new Set(items.map((i) => i.id)))}>{all ? "None" : "All"}</button>
      {targets.length > 0 && (
        <Menu trigger={<Icon name="add" />} label="Add to a collection">
          {targets.map((c) => <MenuItem key={c.id} icon="bookmarks" disabled={!selected.size} onClick={() => submit({ intent: "add_to", to: c.id, entity_id: entityIds })}>{c.title}</MenuItem>)}
        </Menu>
      )}
      {targets.length > 0 && data.collection.kind !== "saved" && (
        <Menu trigger={<Icon name="move" />} label="Move to a collection">
          {targets.map((c) => <MenuItem key={c.id} icon="bookmarks" disabled={!selected.size} onClick={() => submit({ intent: "move_to", to: c.id, item_id: ids })}>{c.title}</MenuItem>)}
        </Menu>
      )}
      <button type="button" className="btn btn-icon" aria-label="Remove" disabled={!selected.size} onClick={() => setConfirmRemove(true)}><Icon name="delete" /></button>
      {confirmRemove && (
        <Dialog title={`Remove ${plural(selected.size, "item")}?`} onClose={() => setConfirmRemove(false)} actions={
          <>
            <button type="button" className="btn btn-text" onClick={() => setConfirmRemove(false)}>Cancel</button>
            <button type="button" className="btn btn-error" onClick={() => { submit({ intent: "remove", item_id: ids }); setConfirmRemove(false); }}>Remove</button>
          </>
        }>
          <p className="body-large">They leave this collection. The things themselves stay wherever else they are.</p>
        </Dialog>
      )}
    </div>
  );
}
