import { describe, expect, it } from "vitest";
import { ACCEPT, textType } from "../app/lib/file-types";
import { typeFor } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Text types (plans/42): prompts, configs, keyboards, mail filters, and
// searches store by their hash, in the writer's own scope (plans/62, 1.7). The Add flow offers only
// what a person writes or keeps as a document (plans/43, step 6): a config
// or any other text file it drops is plain text, and fonts and routes are
// links, not files.

describe("dropped files find their type", () => {
  it("by extension, as text; anything else textual is plain text", () => {
    expect(textType("notes.md", "")).toBe("text/markdown");
    expect(textType("ada.vcf", "")).toBe("text/vcard");
    expect(textType("site.html", "")).toBe("text/html");
    expect(textType("other.rst", "text/x-rst")).toBe("text/plain");
    expect(textType(".zshrc.sh", "text/x-sh")).toBe("text/plain");
    expect(textType("archive.zip", "application/zip")).toBe(null);
  });

  it("does not offer the file-only types, fonts, or routes", () => {
    expect(textType("starship.toml", "application/toml")).toBe(null);
    expect(textType("trail.gpx", "application/gpx+xml")).toBe(null);
    expect(textType("filters.xml", "application/xml")).toBe(null);
    for (const ext of [".gpx", ".ttf", ".otf", ".woff2", ".toml", ".xml"]) expect(ACCEPT.split(",")).not.toContain(ext);
    for (const ext of [".md", ".vcf", ".json", ".html"]) expect(ACCEPT.split(",")).toContain(ext);
  });
});

describe("text types store globally by hash", () => {
  it("each new media type is the writer's own", () => {
    for (const mt of ["text/vnd.menagerie.prompt", "text/x-shellscript", "application/toml", "application/yaml", "text/css", "application/vnd.menagerie.keyboard+json", "application/atom+xml", "application/opensearchdescription+xml"]) {
      expect(typeFor(mt).mode, mt).toBe("personal");
    }
  });

  it("the same prompt pasted by two people is two things, each listed under its own type", async () => {
    const a = await makePerson("one");
    const b = await makePerson("two");
    const body = "---\nname: Editor\nkind: system\n---\nYou are an editor.";
    const ca = (await call("POST", "/collections", { headers: a.headers, body: { title: "Prompts" } })).json as { id: string };
    const cb = (await call("POST", "/collections", { headers: b.headers, body: { title: "Prompts" } })).json as { id: string };
    const first = await call("POST", `/collections/${ca.id}/items`, { headers: a.headers, body: { items: [{ entity: { media_type: "text/vnd.menagerie.prompt", body, title: "Editor" } }] } });
    const second = await call("POST", `/collections/${cb.id}/items`, { headers: b.headers, body: { items: [{ entity: { media_type: "text/vnd.menagerie.prompt", body, title: "Editor" } }] } });
    expect(first.status).toBe(200);
    const ea = ((first.json.added as Json[])[0]!.entity as Json).id;
    const eb = ((second.json.added as Json[])[0]!.entity as Json).id;
    expect(ea).not.toBe(eb);
    expect(second.json.results).toMatchObject([{ status: "added" }]);
    // B cannot read A's copy; each reads their own.
    expect((await call("GET", `/entities/${ea}/bytes`, { headers: b.headers })).status).toBe(404);
    // Written as the former prompt type, it is stored as a JSON-LD Prompt (plans/43).
    const bytes = await call("GET", `/entities/${eb}/bytes`, { headers: b.headers });
    expect(bytes.status).toBe(200);
    expect(JSON.parse(bytes.text)).toEqual({ "@context": "https://types.artifact.com/context.jsonld", "@type": "Prompt", name: "Editor", promptKind: "SystemPrompt", text: "You are an editor." });
    const list = await call("GET", `/collections/${ca.id}`, { headers: a.headers });
    expect(((list.json.items as Json[])[0]!.entity as Json)).toMatchObject({ media_type: "application/ld+json", subtype: "Prompt" });
  });
});
