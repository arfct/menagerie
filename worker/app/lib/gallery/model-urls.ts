// Where each type's model is served, by its key. Vite answers this for the
// website; renderers/build.mjs puts its own table in this file's place when it
// bundles the scene for the render origin's gallery page.
const FILES = import.meta.glob<string>("./models/*.glb", { query: "?url", import: "default", eager: true });

export const MODEL_URLS: Record<string, string | undefined> = Object.fromEntries(Object.entries(FILES).map(([file, url]) => [file.slice("./models/".length, -".glb".length), url]));
