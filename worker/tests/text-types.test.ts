import { describe, expect, it } from "vitest";
import { sniffText, textType } from "../app/lib/file-types";
import { typeFor } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Text types (plans/42): prompts, configs, keyboards, mail filters, and
// searches store as global things by their hash, and a dropped file finds
// its type by extension, with a look at the text for .xml and .json.

const FEED = `<?xml version='1.0' encoding='UTF-8'?><feed xmlns='http://www.w3.org/2005/Atom' xmlns:apps='http://schemas.google.com/apps/2006'><entry><apps:property name='from' value='a@b'/><apps:property name='shouldArchive' value='true'/></entry></feed>`;
const OSD = `<?xml version="1.0"?><OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/"><ShortName>X</ShortName><Url type="text/html" template="https://x.example/?q={searchTerms}"/></OpenSearchDescription>`;

describe("dropped files find their type", () => {
  it("by extension, as text", () => {
    expect(textType("notes.md", "")).toBe("text/markdown");
    expect(textType(".zshrc.sh", "")).toBe("text/x-shellscript");
    expect(textType("starship.toml", "")).toBe("application/toml");
    expect(textType("ci.yml", "application/octet-stream")).toBe("application/yaml");
    expect(textType("config.ini", "")).toBe("application/x-ini");
    expect(textType("site.css", "text/css")).toBe("text/css");
    expect(textType("other.rst", "text/x-rst")).toBe("text/plain");
    expect(textType("archive.zip", "application/zip")).toBe(null);
  });

  it("an .xml is a mail filter export or a search by its text, else plain text", () => {
    expect(sniffText("application/xml", FEED)).toBe("application/atom+xml");
    expect(sniffText("application/xml", OSD)).toBe("application/opensearchdescription+xml");
    expect(sniffText("application/xml", "<feed xmlns='http://www.w3.org/2005/Atom'><entry/></feed>")).toBe("text/plain");
    expect(sniffText("application/xml", "<note/>")).toBe("text/plain");
  });

  it("a .json is a keyboard when it is a KLE array, else data", () => {
    expect(sniffText("application/json", JSON.stringify([{ name: "x" }, ["Esc", { w: 2 }, "Tab"]]))).toBe("application/vnd.menagerie.keyboard+json");
    expect(sniffText("application/json", JSON.stringify({ name: "x", layout: [["a"]] }))).toBe("application/vnd.menagerie.keyboard+json");
    expect(sniffText("application/json", JSON.stringify({ a: 1 }))).toBe("application/json");
    expect(sniffText("application/json", JSON.stringify([1, 2]))).toBe("application/json");
    expect(sniffText("application/json", "not json")).toBe("application/json");
    expect(sniffText("text/markdown", "# x")).toBe("text/markdown");
  });
});

describe("text types store globally by hash", () => {
  it("each new media type is a global record", () => {
    for (const mt of ["text/vnd.menagerie.prompt", "text/x-shellscript", "application/toml", "application/yaml", "text/css", "application/vnd.menagerie.keyboard+json", "application/atom+xml", "application/opensearchdescription+xml"]) {
      expect(typeFor(mt).mode, mt).toBe("global");
    }
  });

  it("the same prompt pasted by two people is one thing, listed under its own type", async () => {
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
    expect(ea).toBe(eb);
    // Written as the former prompt type, it is stored as a JSON-LD Prompt (plans/43).
    const bytes = await call("GET", `/entities/${ea}/bytes`, { headers: b.headers });
    expect(bytes.status).toBe(200);
    expect(JSON.parse(bytes.text)).toEqual({ "@context": "https://types.artifact.com/context.jsonld", "@type": "Prompt", name: "Editor", promptKind: "SystemPrompt", text: "You are an editor." });
    const list = await call("GET", `/collections/${ca.id}`, { headers: a.headers });
    expect(((list.json.items as Json[])[0]!.entity as Json)).toMatchObject({ media_type: "application/ld+json", subtype: "Prompt" });
  });
});
