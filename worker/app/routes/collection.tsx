import type { Route } from "./+types/collection";
import { CollectionPage } from "../components/CollectionPage";
import { apiCall } from "../lib/api.server";
import { collectionAction, loadBySlug } from "../lib/collection.server";
import type { CollectionSummary } from "../lib/types";

// /@{handle}/{slug}: the collection page in its readable form (plans/10).
// Works logged out for link and public grants, carries OpenGraph tags and
// h-feed markup, and adds noindex for link grants (plans/03, plans/05).

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const [data, mine, saved] = await Promise.all([
    loadBySlug(context, request, params.handleAt, params.slug),
    apiCall<{ items: CollectionSummary[] }>(context, request, "/collections"),
    apiCall<CollectionSummary>(context, request, "/me/saved?limit=0"),
  ]);
  const collections = [...(saved.ok ? [saved.data] : []), ...(mine.ok ? mine.data.items : [])];
  return { ...data, collections };
}

export function meta({ data }: Route.MetaArgs) {
  if (!data) return [{ title: "Not found" }];
  const c = data.collection;
  const description = c.description ?? `${c.item_count} ${c.item_count === 1 ? "thing" : "things"} by @${c.owner.handle}`;
  const tags: Record<string, string>[] = [
    { title: `${c.title} · Menagerie` },
    { name: "description", content: description },
    { property: "og:title", content: c.title },
    { property: "og:description", content: description },
    { property: "og:type", content: "article" },
    { property: "og:url", content: data.canonical },
    { property: "og:site_name", content: "Menagerie" },
    { name: "twitter:card", content: "summary_large_image" },
    { property: "og:image", content: `${new URL(data.canonical).origin}/api/collections/${c.id}/og.png${data.token ? `?token=${encodeURIComponent(data.token)}` : ""}` },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
  ];
  if (c.visibility !== "public") tags.push({ name: "robots", content: "noindex" });
  return tags;
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const data = await loadBySlug(context, request, params.handleAt, params.slug);
  return collectionAction(context, request, data.collection.id);
}

export default function Collection({ loaderData, actionData }: Route.ComponentProps) {
  return <CollectionPage data={loaderData} actionData={actionData} collections={loaderData.collections} />;
}
