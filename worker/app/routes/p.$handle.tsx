import { createFileRoute, redirect } from "@tanstack/react-router";

/** /p/{handle} was the first address; /@{handle} is the one (plans/10). */
export const Route = createFileRoute("/p/$handle")({
  beforeLoad: ({ params }) => {
    throw redirect({ href: `/@${params.handle}`, statusCode: 301 });
  },
});
