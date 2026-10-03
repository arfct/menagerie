import { redirect } from "react-router";
import type { Route } from "./+types/person-redirect";

/** /p/{handle} was the first address; /@{handle} is the one (plans/10). */
export function loader({ params }: Route.LoaderArgs) {
  return redirect(`/@${params.handle}`, 301);
}
