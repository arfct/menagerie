import type { Route } from "./+types/home";
import { About } from "../components/About";
import { Gallery, type KindCount } from "../components/Gallery";
import { apiCall } from "../lib/api.server";
import { originOf, siteMeta } from "../lib/meta";

// Signed in: the Gallery, the landing page (plans/11). Signed out: the
// about page, which /about also shows.

export function meta({ matches }: Route.MetaArgs) {
  return siteMeta(originOf(matches), "/", "Menagerie");
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const kinds = await apiCall<{ kinds: KindCount[] }>(context, request, "/me/kinds");
  if (kinds.status === 401) return { signedIn: false as const };
  return { signedIn: true as const, kinds: kinds.ok ? kinds.data.kinds : [] };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  if (!loaderData.signedIn) return <About />;
  return (
    <main className="page">
      <Gallery kinds={loaderData.kinds} />
    </main>
  );
}
