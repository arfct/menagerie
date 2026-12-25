import { useRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { worker } from "./cloudflare.server";

// The page's script nonce (#226). The Worker makes one per request and names
// it in the CSP; the router puts it on every inline script it writes. In the
// browser the router reads it back from the csp-nonce meta tag.

export const requestNonce = createIsomorphicFn()
  .server((): string | undefined => worker().nonce)
  .client((): string | undefined => undefined);

/** The nonce for an inline script a component renders itself. */
export const useNonce = (): string | undefined => useRouter().options.ssr?.nonce;
