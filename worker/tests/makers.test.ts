import { describe, expect, it } from "vitest";
import { COLORS_MEDIA_TYPE } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Palettes and contacts as things (plans/42, 4 and 7): a palette's small
// body rides along in the record, since its wall view needs every
// palette's bytes at once; a contact written as a vCard is stored as a
// Contact (plans/43), JSON-LD, whose body rides along as every JSON's does.

describe("palettes and contacts", () => {
  it("lists a palette with its body and a contact as JSON-LD", async () => {
    const a = await makePerson("mixer");
    const c = (await call("POST", "/collections", { headers: a.headers, body: { title: "Mixed" } })).json as { id: string };
    const palette = "#1f5a3f\tForest\n#eceee4\tLinen\n";
    const vcard = "BEGIN:VCARD\r\nVERSION:4.0\r\nFN:Ada Lovelace\r\nN:Lovelace;Ada;;;\r\nTEL;VALUE=uri:tel:+442079460958\r\nEND:VCARD\r\n";
    const added = await call("POST", `/collections/${c.id}/items`, { headers: a.headers, body: { items: [
      { entity: { media_type: COLORS_MEDIA_TYPE, body: palette, title: "Woodland" } },
      { entity: { media_type: "text/vcard", body: vcard, title: "Ada Lovelace" } },
    ] } });
    expect(added.status).toBe(200);
    expect((added.json.results as Json[]).map((r) => r.status)).toEqual(["added", "added"]);
    const items = (await call("GET", `/collections/${c.id}`, { headers: a.headers })).json.items as Json[];
    const byType = Object.fromEntries(items.map((i) => [(i.entity as Json).media_type, i.entity as Json]));
    expect(byType[COLORS_MEDIA_TYPE]!.body).toBe(palette);
    const contact = byType["application/ld+json"]!;
    expect(contact).toMatchObject({ subtype: "Contact", title: "Ada Lovelace" });
    expect(JSON.parse(contact.body as string)).toMatchObject({ "@type": "Contact", name: "Ada Lovelace", givenName: "Ada", familyName: "Lovelace" });
    // The catalog names it once, by its class and its media types (plans/43), written as JSON-LD now that the contact renderer reads it.
    const types = (await call("GET", "/types", { headers: a.headers })).json.types as Json[];
    expect(types.find((t) => t.class === "artifact:Contact")).toMatchObject({ key: "contact", label: "Contact", plural: "Contacts", icon: "person", media_types: ["application/ld+json", "text/vcard"], write: { media_type: "application/ld+json", subtype: "Contact" }, makeable: true });
  });
});
