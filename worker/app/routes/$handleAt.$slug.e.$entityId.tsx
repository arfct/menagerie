import { createFileRoute } from "@tanstack/react-router";
import { ItemMode, itemHead, itemLoader } from "../components/modes/ItemMode";

export const Route = createFileRoute("/$handleAt/$slug/e/$entityId")({
  loader: itemLoader,
  head: itemHead,
  component: Item,
});

function Item() {
  const data = Route.useLoaderData();
  return <ItemMode entity={data.entity} status={data.status} />;
}
