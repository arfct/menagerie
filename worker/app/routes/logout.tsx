import { createFileRoute, redirect } from "@tanstack/react-router";

// Signing out is a call from the account menu (server/auth.ts); the address alone goes home.
export const Route = createFileRoute("/logout")({
  beforeLoad: () => {
    throw redirect({ href: "/" });
  },
});
