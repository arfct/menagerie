import type { Route } from "./+types/home";

export function meta(_: Route.MetaArgs) {
  return [
    { title: "Collections" },
    { name: "description", content: "Keep things, make lists, share them." },
  ];
}

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl p-4">
      <h1 className="text-2xl font-semibold">Collections</h1>
      <p className="mt-2" style={{ color: "var(--muted)" }}>
        Keep things, make lists, share them. A project of the Artifact Creative Foundation.
      </p>
    </main>
  );
}
