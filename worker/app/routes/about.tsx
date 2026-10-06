import { createFileRoute } from "@tanstack/react-router";
import { About } from "../components/About";
import { originOf, siteHead } from "../lib/meta";
import { useRoot } from "../lib/session";

// /about: the page signed-out visitors see at /, shown to anyone.

export const Route = createFileRoute("/about")({
  head: ({ matches }) => siteHead(originOf(matches), "/about", "About · Menagerie"),
  component: AboutRoute,
});

function AboutRoute() {
  const root = useRoot();
  return <About signedIn={Boolean(root.me)} />;
}
