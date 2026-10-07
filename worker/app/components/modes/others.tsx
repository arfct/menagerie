import { AddFlow } from "../AddFlow";
import { Dialog } from "../Dialog";
import { Icon } from "../Icon";
import { ShareDialog } from "../ShareDialog";
import { useCollectionContext } from "./context";

/** Reorder mode: the bar; the parent renders the draggable list. */
export function ReorderMode() {
  const ctx = useCollectionContext();
  return (
    <div className="mode-bar -mx-4 sm:-mx-6">
      <button type="button" className="btn btn-icon" aria-label="Done" onClick={ctx.close}><Icon name="close" /></button>
      <span className="title-medium grow">Drag to reorder</span>
      <button type="button" className="btn btn-filled" onClick={ctx.close}>Done</button>
    </div>
  );
}

/** Add, started inside a list: the one flow, in a dialog, targeting this list. */
export function AddMode() {
  const ctx = useCollectionContext();
  return (
    <Dialog title={`Add to ${ctx.data.collection.kind === "saved" ? "Saved" : ctx.data.collection.title}`} onClose={ctx.close}>
      <AddFlow collections={ctx.collections} inCollection={ctx.data.collection} onDone={ctx.close} />
    </Dialog>
  );
}

export function ShareMode() {
  const ctx = useCollectionContext();
  if (!ctx.data.acl) return null;
  return <ShareDialog collection={ctx.data.collection} acl={ctx.data.acl} canonical={ctx.data.canonical} onClose={ctx.close} />;
}
