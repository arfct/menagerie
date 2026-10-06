import type { Route } from "./+types/home";
import { About } from "../components/About";
import { Gallery, type TypeCount } from "../components/Gallery";
import { apiCall } from "../lib/api.server";
import { cached } from "../lib/cache";
import { originOf, siteMeta } from "../lib/meta";

// Signed in: the Gallery, the landing page (plans/11). Signed out: the
// about page, which /about also shows.

export function meta({ matches }: Route.MetaArgs) {
  return siteMeta(originOf(matches), "/", "Menagerie");
}

export async function clientLoader({ request, serverLoader }: Route.ClientLoaderArgs) {
  return cached("home", request, serverLoader);
}
// During hydration serverLoader hands back the server-rendered data without a request, which seeds the memory.
clientLoader.hydrate = true as const;

export async function loader({ request, context }: Route.LoaderArgs) {
  const types = await apiCall<{ types: TypeCount[] }>(context, request, "/me/types");
  if (types.status === 401) return { signedIn: false as const };
  return { signedIn: true as const, types: types.ok ? types.data.types : [] };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  if (!loaderData.signedIn) return <About />;
  return (
    <main className="page">
      <Gallery types={loaderData.types} />
    </main>
  );
}
