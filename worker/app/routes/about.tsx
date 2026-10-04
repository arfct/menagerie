import type { Route } from "./+types/about";
import { About } from "../components/About";
import { originOf, siteMeta } from "../lib/meta";
import { useRoot } from "../root";

// /about: the page signed-out visitors see at /, shown to anyone.

export function meta({ matches }: Route.MetaArgs) {
  return siteMeta(originOf(matches), "/about", "About · Menagerie");
}

export default function AboutRoute() {
  const root = useRoot();
  return <About signedIn={Boolean(root?.me)} />;
}
