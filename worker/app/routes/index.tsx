import { createFileRoute } from "@tanstack/react-router";
import { About } from "../components/About";
import { Gallery } from "../components/Gallery";
import { SaveAnywhere } from "../components/SaveAnywhere";
import { originOf, siteHead } from "../lib/meta";
import { homeQuery } from "../lib/queries";

// Signed in: the Gallery, the landing page (plans/11). Signed out: the
// about page, which /about also shows.

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.fetchQuery(homeQuery),
  head: ({ matches }) => siteHead(originOf(matches), "/", "Menagerie"),
  component: Home,
});

function Home() {
  const data = Route.useLoaderData();
  if (!data.signedIn) return <About />;
  return (
    <main className="page">
      <Gallery types={data.types} />
      {/* After the first save (#128), over the field until dismissed. */}
      {data.types.length > 0 && <SaveAnywhere className="relative z-10 max-w-sm" />}
    </main>
  );
}
