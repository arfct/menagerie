import { createFileRoute } from "@tanstack/react-router";
import { AddFlow } from "../components/AddFlow";
import { AgentInvite } from "../components/AgentInvite";
import { PageHeader } from "../components/PageHeader";
import { titleHead } from "../lib/meta";
import { addPageQuery } from "../lib/queries";

// /add (plans/10, URLs): the global Add flow and the Web Share Target, which
// arrives with ?url=, ?title=, or ?text= prefilled. ?make=<media type> opens
// that type's renderer in edit mode (plans/13); with &from=<thing id>, made
// from that thing (plans/58). ?pending=1 saves what was pasted on the
// signed-out Gallery before signing in (#126).

const str = (v: unknown) => (typeof v === "string" ? v : undefined);

export const Route = createFileRoute("/add")({
  validateSearch: (s: Record<string, unknown>) => ({ url: str(s.url), text: str(s.text), title: str(s.title), make: str(s.make), from: str(s.from), pending: s.pending === 1 || s.pending === "1" ? (1 as const) : undefined }),
  loaderDeps: ({ search }) => ({ next: `/add${new URLSearchParams(Object.entries(search).filter((e): e is [string, string] => typeof e[1] === "string")).toString() ? `?${new URLSearchParams(Object.entries(search).filter((e): e is [string, string] => typeof e[1] === "string"))}` : ""}` }),
  loader: ({ context, deps }) => context.queryClient.fetchQuery(addPageQuery(deps.next)),
  head: () => titleHead("Add · Menagerie"),
  component: Add,
});

function Add() {
  const { collections } = Route.useLoaderData();
  const search = Route.useSearch();
  const prefill = search.url ?? search.text ?? search.title ?? "";
  const make = search.make ?? null;
  return (
    <main className="page max-w-2xl">
      <h1 className="sr-only">Add</h1>
      <PageHeader caption="Links, places, photos, notes, and files. Menagerie saves each as the type of thing it is." />
      <div className="mt-4 expanded:mt-2"><AddFlow key={`${make ?? "field"}:${search.from ?? ""}`} variant="composer" collections={collections} initial={prefill} make={make} from={search.from ?? null} pending={search.pending === 1} /></div>
      <AgentInvite what="add" className="mt-6 max-w-xl" />
    </main>
  );
}
