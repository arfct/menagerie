import type { Route } from "./+types/collection-id";
import { redirectFromId } from "../lib/collection.server";

// /c/{id}: the permanent form. Exchanges ?key= for a cookie and redirects to
// /@{handle}/{slug}, keeping any child path (plans/10, URLs).
export async function loader({ request, params, context }: Route.LoaderArgs) {
  return redirectFromId(context, request, params.id, params["*"] ?? "");
}
