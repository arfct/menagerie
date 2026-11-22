import { createFileRoute } from "@tanstack/react-router";
import { resolveCollectionId } from "../server/collections";

// /c/{title-slug}-{id}: the permanent form (plans/68); a bare id works too.
// Exchanges ?key= for a cookie and redirects to /@{handle}/{slug}, keeping
// any child path (plans/10, URLs).

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

export const Route = createFileRoute("/c/$id/$")({
  validateSearch: (s: Record<string, unknown>) => ({ key: str(s.key), token: str(s.token) }),
  loaderDeps: ({ search }) => ({ key: search.key ?? search.token ?? null }),
  loader: ({ params, deps }) => resolveCollectionId({ data: { id: params.id, rest: params._splat ?? "", key: deps.key } }),
  component: () => null,
});
