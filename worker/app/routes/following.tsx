import { createFileRoute, redirect } from "@tanstack/react-router";

// /following became Friends (plans/24); old links land there.

export const Route = createFileRoute("/following")({
  beforeLoad: () => {
    throw redirect({ href: "/friends", statusCode: 301 });
  },
});
