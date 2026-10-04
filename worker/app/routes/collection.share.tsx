import { useOutletContext } from "react-router";
import type { CollectionContext } from "../components/CollectionPage";
import { ShareDialog } from "../components/ShareDialog";

export default function ShareMode() {
  const ctx = useOutletContext<CollectionContext>();
  if (!ctx.data.acl) return null;
  return <ShareDialog collection={ctx.data.collection} acl={ctx.data.acl} action={ctx.data.basePath} onClose={ctx.close} />;
}
