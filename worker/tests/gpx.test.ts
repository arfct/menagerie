import { describe, expect, it } from "vitest";
import { call, makePerson, type Json } from "./helpers";

// A route on the map (plans/42, 5): a GPX stores as itself and its body
// rides on the entity in a collection's listing, so the collection's map
// can draw every route from its items the way it draws places.

const GPX = `<?xml version="1.0"?><gpx version="1.1" creator="t"><trk><name>Loop</name><trkseg><trkpt lat="37.89" lon="-122.63"><ele>120</ele></trkpt><trkpt lat="37.90" lon="-122.64"><ele>150</ele></trkpt></trkseg></trk></gpx>`;

describe("a GPX route", () => {
  it("stores as application/gpx+xml and lists with its body, where a markdown note's body stays out", async () => {
    const a = await makePerson("hiker");
    const c = (await call("POST", "/collections", { headers: a.headers, body: { title: "Tam" } })).json as { id: string };
    const added = await call("POST", `/collections/${c.id}/items`, { headers: a.headers, body: { items: [{ entity: { media_type: "application/gpx+xml", body: GPX, title: "Loop" } }, { entity: { media_type: "text/markdown", body: "# A note", title: "Note" } }] } });
    expect(added.status).toBe(200);
    const listed = await call("GET", `/collections/${c.id}`, { headers: a.headers });
    expect(listed.status).toBe(200);
    const items = listed.json.items as Json[];
    const route = items.find((i) => (i.entity as Json).media_type === "application/gpx+xml")!.entity as Json;
    expect(route.body).toBe(GPX);
    expect(route.title).toBe("Loop");
    const note = items.find((i) => (i.entity as Json).media_type === "text/markdown")!.entity as Json;
    expect(note.body).toBeNull();
  });
});
