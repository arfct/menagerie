import { describe, expect, it } from "vitest";
import { isClear, jsonLdCandidate, linkCandidate, linkTitle, mediaLabel, typeLabel } from "./candidates";
import type { Candidate } from "./types";

const page = { url: "https://example.com/recipes/pie", title: "Pie — Example" };
const block = (v: unknown) => JSON.stringify(v);
const body = (c: Candidate) => JSON.parse(c.entity_input!.body!) as Record<string, unknown>;

describe("jsonLdCandidate", () => {
  it("builds the candidate the web builds from pasted JSON, with the page as alias", () => {
    const c = jsonLdCandidate([block({ "@context": "https://schema.org", "@type": "Recipe", name: "Apple pie" })], page)!;
    expect(c).toMatchObject({ media_type: "application/ld+json", confidence: 1, title: "Apple pie" });
    expect(c.entity_input).toMatchObject({ media_type: "application/ld+json", subtype: "Recipe", title: "Apple pie", aliases: [page.url] });
    expect(body(c)).toEqual({ "@context": "https://schema.org", "@type": "Recipe", name: "Apple pie" });
  });

  it("returns null when no block carries a handled type", () => {
    expect(jsonLdCandidate([block({ "@type": "WebPage", name: "Home" }), block({ "@type": "BreadcrumbList" })], page)).toBeNull();
    expect(jsonLdCandidate([], page)).toBeNull();
  });

  it("finds the handled node in an array", () => {
    const c = jsonLdCandidate([block([{ "@type": "WebSite" }, { "@type": "Product", name: "Kettle" }])], page)!;
    expect(c.entity_input!.subtype).toBe("Product");
    expect(c.title).toBe("Kettle");
  });

  it("lifts the handled node out of a @graph and keeps the document's context", () => {
    const doc = { "@context": "https://schema.org", "@graph": [{ "@type": "Organization", name: "Acme" }, { "@type": "Restaurant", name: "Chez Acme" }] };
    const c = jsonLdCandidate([block(doc)], page)!;
    expect(c.entity_input!.subtype).toBe("Restaurant");
    expect(body(c)).toEqual({ "@context": "https://schema.org", "@type": "Restaurant", name: "Chez Acme" });
  });

  it("takes the first handled type from a type array and looks inside mainEntity", () => {
    const multi = jsonLdCandidate([block({ "@type": ["Thing", "LocalBusiness", "Restaurant"], name: "Bar" })], page)!;
    expect(multi.entity_input!.subtype).toBe("LocalBusiness");
    const nested = jsonLdCandidate([block({ "@type": "WebPage", mainEntity: { "@type": "Movie", name: "Heat" } })], page)!;
    expect(nested.entity_input!.subtype).toBe("Movie");
    expect(nested.title).toBe("Heat");
  });

  it("falls back to the page title, then the URL, when name is missing", () => {
    expect(jsonLdCandidate([block({ "@type": "Event" })], page)!.title).toBe("Pie — Example");
    expect(jsonLdCandidate([block({ "@type": "Event", name: "  " })], { url: page.url })!.title).toBe("example.com/recipes/pie");
  });

  it("skips blocks that are not JSON", () => {
    const c = jsonLdCandidate(["{not json", block({ "@type": "Book", name: "Dune" })], page)!;
    expect(c.entity_input!.subtype).toBe("Book");
  });
});

describe("link fallback", () => {
  it("titles the link with host and path, scheme and www stripped, at most 80 characters", () => {
    expect(linkTitle("https://www.example.com/a/b?c=1")).toBe("example.com/a/b?c=1");
    expect(linkTitle("http://example.com/" + "x".repeat(100))).toHaveLength(80);
    const c = linkCandidate("https://www.example.com/post");
    expect(c).toMatchObject({ media_type: "text/uri-list", confidence: 1, title: "example.com/post", subtitle: "Saved as a link" });
    expect(c.entity_input).toEqual({ media_type: "text/uri-list", body: "https://www.example.com/post", title: "example.com/post", aliases: ["https://www.example.com/post"] });
  });
});

describe("isClear", () => {
  const at = (...confidences: number[]): Candidate[] => confidences.map((confidence) => ({ media_type: "x", confidence }));
  it("is true for one candidate at any confidence", () => {
    expect(isClear(at(0.3))).toBe(true);
  });
  it("is true when the top is at least 0.9 and leads by 0.1", () => {
    expect(isClear(at(0.95, 0.5))).toBe(true);
    expect(isClear(at(0.9, 0.79))).toBe(true);
  });
  it("is false when the top is under 0.9 or the next is close", () => {
    expect(isClear(at(0.95, 0.9))).toBe(false);
    expect(isClear(at(0.8, 0.2))).toBe(false);
    expect(isClear(at(0.9, 0.8))).toBe(false);
    expect(isClear([])).toBe(false);
  });
});

describe("typeLabel", () => {
  it("spaces the schema.org type and names bare media types", () => {
    expect(typeLabel({ media_type: "application/ld+json", confidence: 1, entity_input: { media_type: "application/ld+json", subtype: "LocalBusiness" } })).toBe("Local Business");
    expect(typeLabel({ media_type: "text/uri-list", confidence: 1 })).toBe("Link");
    expect(typeLabel({ media_type: "image/png", confidence: 1 })).toBe("Image");
    expect(typeLabel({ media_type: "font/woff2", confidence: 1 })).toBe("font/woff2");
  });
});

describe("mediaLabel", () => {
  it("names an item's entity the way typeLabel names a candidate", () => {
    expect(mediaLabel("application/ld+json", "Recipe")).toBe("Recipe");
    expect(mediaLabel("text/markdown", null)).toBe("Note");
    expect(mediaLabel("image/jpeg")).toBe("Image");
  });

  it("calls a collection inside a collection a collection, whatever its kind", () => {
    expect(mediaLabel("application/vnd.menagerie+json", "ranked")).toBe("Collection");
  });
});
