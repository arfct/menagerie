import type { EntryContext, RouterContextProvider } from "react-router";
import { cloudflareContext } from "./lib/cloudflare.server";
import { ServerRouter } from "react-router";
import { isbot } from "isbot";
import { renderToReadableStream } from "react-dom/server";

export default async function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext,
  _loadContext: Pick<RouterContextProvider, "get">,
) {
  let shellRendered = false;
  const userAgent = request.headers.get("user-agent");

  const body = await renderToReadableStream(<ServerRouter context={routerContext} url={request.url} />, {
    onError(error: unknown) {
      responseStatusCode = 500;
      if (shellRendered) console.error(error);
    },
  });
  shellRendered = true;

  // Bots and SPA-mode prerendering get the whole document; browsers stream.
  if ((userAgent && isbot(userAgent)) || routerContext.isSpaMode) {
    await body.allReady;
  }

  responseHeaders.set("Content-Type", "text/html");
  const env = _loadContext.get(cloudflareContext).env;
  responseHeaders.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      // wasm-unsafe-eval lets the gallery's meshopt decoder compile its
      // WebAssembly; it does not allow eval() of JavaScript.
      "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      // GLTFLoader decodes a model's embedded textures through blob: URLs.
      "img-src 'self' https: data: blob:",
      // Page-trusted renderers (plans/13) fetch the map's basemap and tiles
      // from the render origin and its glyphs and sprites from Protomaps, and
      // MapLibre starts its worker from a blob.
      `connect-src 'self' blob: ${env.RENDER_ORIGIN} https://protomaps.github.io`,
      "worker-src 'self' blob:",
      `frame-src ${env.RENDER_ORIGIN}`,
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self' https://accounts.google.com https://appleid.apple.com",
      "frame-ancestors 'none'",
    ].join("; "),
  );
  responseHeaders.set("Referrer-Policy", "strict-origin-when-cross-origin");
  responseHeaders.set("X-Content-Type-Options", "nosniff");
  return new Response(body, { headers: responseHeaders, status: responseStatusCode });
}
