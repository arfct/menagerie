// Non-JavaScript modules the Worker imports (the Cloudflare Vite plugin's
// default rules): .bin as raw bytes, .wasm as a compiled module.
declare module "*.bin" {
  const bytes: ArrayBuffer;
  export default bytes;
}
declare module "*.wasm" {
  const module: WebAssembly.Module;
  export default module;
}
