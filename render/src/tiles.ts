import { PMTiles, type Source, type RangeResponse } from "pmtiles";

// Vector tiles from one PMTiles archive in R2 (decision: Protomaps on R2,
// plans/07). Each tile is one or two ranged reads of the archive; the
// header and directories are cached in memory per isolate. The owner
// uploads the extract as tiles/basemap.pmtiles.

class R2Source implements Source {
  constructor(private bucket: R2Bucket, private key: string) {}
  getKey() {
    return this.key;
  }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const obj = await this.bucket.get(this.key, { range: { offset, length } });
    if (!obj) throw new Error("archive_missing");
    const data = await obj.arrayBuffer();
    return { data, etag: obj.httpEtag, cacheControl: obj.httpMetadata?.cacheControl, expires: obj.httpMetadata?.cacheExpiry?.toISOString() };
  }
}

let archive: PMTiles | null = null;

export async function serveTile(bucket: R2Bucket | undefined, z: number, x: number, y: number): Promise<Response> {
  if (!bucket) return new Response("No tile bucket bound", { status: 404 });
  try {
    archive ??= new PMTiles(new R2Source(bucket, "tiles/basemap.pmtiles"));
    const header = await archive.getHeader();
    if (z < header.minZoom || z > header.maxZoom) return new Response(null, { status: 204 });
    const tile = await archive.getZxy(z, x, y);
    if (!tile) return new Response(null, { status: 204 });
    return new Response(tile.data, {
      headers: {
        "content-type": "application/vnd.mapbox-vector-tile",
        "content-encoding": header.tileCompression === 2 ? "gzip" : header.tileCompression === 3 ? "br" : "identity",
        "cache-control": "public, max-age=86400",
        "access-control-allow-origin": "*",
      },
    });
  } catch (err) {
    if ((err as Error).message === "archive_missing") return new Response("Tiles not uploaded", { status: 404 });
    throw err;
  }
}
