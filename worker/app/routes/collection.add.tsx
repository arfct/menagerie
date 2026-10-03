import { useOutletContext } from "react-router";
import { AddFlow } from "../components/AddFlow";
import type { CollectionContext } from "../components/CollectionPage";
import { Dialog } from "../components/Dialog";

// Add, started inside a list: the one flow, in a dialog, targeting this list.
export default function AddMode() {
  const ctx = useOutletContext<CollectionContext>();
  return (
    <Dialog title={`Add to ${ctx.data.collection.kind === "saved" ? "Saved" : ctx.data.collection.title}`} onClose={ctx.close}>
      <AddFlow collections={ctx.collections} inCollection={ctx.data.collection} onDone={ctx.close} />
    </Dialog>
  );
}
