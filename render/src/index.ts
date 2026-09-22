// Serves the static renderer assets with the headers the sandbox contract
// requires. Step 7 adds the iframe page and the renderer registry; step 1
// serves a placeholder so the deployment exists.
interface Env {
  ASSETS: Fetcher;
}

export default {
  async fetch(request, env) {
    const res = await env.ASSETS.fetch(request);
    const headers = new Headers(res.headers);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("Cross-Origin-Resource-Policy", "cross-origin");
    return new Response(res.body, { status: res.status, headers });
  },
} satisfies ExportedHandler<Env>;
