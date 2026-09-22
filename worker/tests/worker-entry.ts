// Test-only Worker entry. vitest-pool-workers needs a `main` that exports
// the Durable Object classes bound in wrangler.test.jsonc; the production
// entry imports the React Router virtual build, which does not exist here.
export { CollectionCoordinator } from "../src/collections/coordinator";
export { TokenRateLimiter } from "../src/auth/ratelimit";

export default {
  fetch() {
    return new Response("test entry", { status: 404 });
  },
} satisfies ExportedHandler;
