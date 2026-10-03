import { useOutletContext } from "react-router";
import type { CollectionContext } from "../components/CollectionPage";
import { Icon } from "../components/Icon";

// Reorder mode: the bar; the parent renders the draggable list.
export default function ReorderMode() {
  const ctx = useOutletContext<CollectionContext>();
  return (
    <div className="mode-bar -mx-4 sm:-mx-6">
      <button type="button" className="btn btn-icon" aria-label="Done" onClick={ctx.close}><Icon name="close" /></button>
      <span className="title-medium grow">Drag to reorder</span>
      <button type="button" className="btn btn-filled" onClick={ctx.close}>Done</button>
    </div>
  );
}
