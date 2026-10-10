import { initWasm, Resvg } from "@resvg/resvg-wasm";
import resvgWasm from "@resvg/resvg-wasm/index_bg.wasm";
import sansRegular from "./fonts/InstrumentSans-Regular.bin";
import sansSemiBold from "./fonts/InstrumentSans-SemiBold.bin";
import nameRegular from "./fonts/LibreBaskerville-Regular.bin";
import nameItalic from "./fonts/LibreBaskerville-Italic.bin";
import marginItalic from "./fonts/Lora-Italic.bin";

// SVG to PNG inside the Worker, with resvg compiled to WebAssembly and the
// site's three typefaces loaded from bundled TrueType files, so share cards
// are PNGs that every unfurler accepts, with no outside renderer.

let ready: Promise<void> | null = null;
const fonts = [sansRegular, sansSemiBold, nameRegular, nameItalic, marginItalic].map((b) => new Uint8Array(b));

export async function svgToPng(svg: string): Promise<Uint8Array> {
  ready ??= initWasm(resvgWasm);
  await ready;
  const resvg = new Resvg(svg, { font: { fontBuffers: fonts, loadSystemFonts: false, defaultFontFamily: "Instrument Sans" } });
  return resvg.render().asPng();
}
