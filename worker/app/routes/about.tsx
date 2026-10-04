import type { Route } from "./+types/about";
import { About } from "../components/About";
import { useRoot } from "../root";

// /about: the page signed-out visitors see at /, shown to anyone.

export function meta(_: Route.MetaArgs) {
  return [{ title: "About · Menagerie" }, { name: "description", content: "Collect anything. Curate together, with your friends and agents." }];
}

export default function AboutRoute() {
  const root = useRoot();
  return <About signedIn={Boolean(root?.me)} />;
}
