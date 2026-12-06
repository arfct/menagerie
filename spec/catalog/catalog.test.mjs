import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chain, checkAlias, describe as describeEntity, isA, isKnown, listTypes, resolve, sameType, validate } from "./index.js";

const ld = (subtype) => ({ media_type: "application/ld+json", subtype });

describe("the catalog", () => {
  it("is sound: every type reaches Thing, every parent is known, every example fits its pattern", () => {
    assert.deepEqual(validate(), []);
  });

  it("inherits from the nearest entry and accumulates identifiers up the chain", () => {
    const game = resolve(ld("VideoGame"));
    assert.deepEqual(chain("VideoGame"), ["VideoGame", "Game", "CreativeWork", "Thing"]);
    assert.equal(game.key, "game");
    assert.equal(game.icon, "game");
    assert.equal(game.label, "Video game");
    assert.deepEqual(game.marks, {
      want: { label: "Want to play", verb: "wants to play", again: "Want to play again" },
      done: { label: "Played", verb: "played" },
      own: { label: "Own", verb: "owns" },
    });
    assert.deepEqual(game.statuses, ["been", "own", "want", "recommend"]);
    // A mark's words merge per mark: a restaurant takes Want to try from food places and Been from places.
    const restaurant = resolve(ld("Restaurant"));
    assert.equal(restaurant.marks.want?.label, "Want to try");
    assert.equal(restaurant.marks.done?.verb, "went to");
    assert.equal(restaurant.marks.own, null);
    // A type can take a mark away: a person is met, never wanted or owned.
    assert.deepEqual(resolve(ld("Person")).marks, { want: null, done: { label: "Met", verb: "met" }, own: null });
    // Types with no words of their own get the root's: want, nothing else.
    assert.deepEqual(resolve({ media_type: "application/x-unknown" }).marks, { want: { label: "Want", verb: "wants", again: "Want again" }, done: null, own: null });
    assert.equal(resolve({ media_type: "image/png" }).marks.want, null);
    assert.deepEqual(game.card, ["gamePlatform", "publisher", "datePublished"]);
    assert.deepEqual(game.identity.map((i) => i.scheme), ["nintendo", "igdb", "apple", "wikidata"]);
    assert.equal(game.ranked, true);
  });

  it("knows undeclared types through the tree", () => {
    const board = resolve(ld("BoardGame"));
    assert.equal(board.known, true, "in the tree, no entry of its own");
    assert.equal(board.key, "game");
    assert.deepEqual(board.identity.map((i) => i.scheme), ["igdb", "apple", "wikidata"], "every work may carry an Apple id (plans/42)");
    const cafe = resolve(ld("CafeOrCoffeeShop"));
    assert.equal(cafe.known, true);
    assert.equal(cafe.key, "place");
    assert.equal(cafe.label, "Place", "the nearest entry names it");
    assert.deepEqual(cafe.identity.map((i) => i.scheme), ["google-place", "osm", "wikidata"]);
    assert.equal(isKnown("Restaurant"), true);
    assert.equal(isKnown("Thing"), false);
    assert.equal(isKnown("CreativeWork"), false, "abstract");
    assert.equal(isKnown("WebPage"), false, "a page's own block is not the thing on it: the entry says extract: false (plans/42)");
    assert.equal(resolve(ld("WebPage")).key, "link", "yet the type itself is described");
    assert.equal(resolve(ld("WebPage")).display.ratio, "1.91 / 1");
    assert.equal(sameType(ld("WebPage"), { media_type: "text/uri-list" }), true, "a page and a bare link are one kind");
    assert.equal(isKnown("Article"), false);
    assert.equal(isKnown("Game"), true);
    assert.equal(isKnown("Spaceship"), false);
    assert.equal(resolve(ld("Spaceship")).label, "Spaceship");
  });

  it("resolves media types and images", () => {
    assert.equal(resolve({ media_type: "text/vnd.menagerie.colors" }).key, "palette");
    assert.equal(resolve({ media_type: "image/png" }).key, "image");
    assert.equal(resolve({ media_type: "image/png" }).known, true);
    assert.equal(resolve({ media_type: "application/octet-stream" }).known, false);
    assert.equal(resolve({ media_type: "application/ld+json; charset=utf-8", subtype: "Recipe" }).key, "recipe");
  });

  it("matches by ancestry: a Places collection takes a restaurant, a Games collection a video game", () => {
    assert.equal(sameType(ld("Place"), ld("Restaurant")), true);
    assert.equal(sameType(ld("Restaurant"), ld("Place")), true);
    assert.equal(sameType(ld("Game"), ld("VideoGame")), true);
    assert.equal(sameType(ld("Recipe"), ld("VideoGame")), false);
    assert.equal(sameType(ld("CreativeWork"), ld("Movie")), true);
    assert.equal(sameType({ media_type: "image/png" }, { media_type: "image/jpeg" }), true);
    assert.equal(sameType({ media_type: "text/markdown" }, { media_type: "text/plain" }), true, "both are text by key");
    assert.equal(sameType(ld("Place"), { media_type: "text/uri-list" }), false);
    assert.equal(isA("Hotel", "Place"), true);
  });

  it("checks aliases against the type's identifiers and teaches on refusal", () => {
    assert.equal(checkAlias(ld("VideoGame"), "nintendo:AGB-BPEE-USA"), null);
    assert.equal(checkAlias(ld("VideoGame"), "nintendo:AGB-BPEE"), null);
    assert.equal(checkAlias(ld("VideoGame"), "igdb:1020"), null);
    assert.equal(checkAlias(ld("VideoGame"), "wikidata:Q1983551"), null);
    assert.equal(checkAlias(ld("VideoGame"), "https://example.com/metroid"), null);
    const wrong = checkAlias(ld("VideoGame"), "steam:12345");
    assert.match(wrong, /"steam:" is not an identifier for a video game/);
    assert.match(wrong, /nintendo:/);
    assert.match(wrong, /igdb:/);
    assert.match(wrong, /wikidata:/);
    assert.match(checkAlias(ld("VideoGame"), "nintendo:pokemon"), /does not look like a Nintendo product code/);
    assert.match(checkAlias(ld("Recipe"), "isbn:9780140449136"), /not an identifier for a recipe/);
    assert.match(checkAlias({ media_type: "text/markdown" }, "isbn:1"), /carries only canonical https URLs/);
    assert.equal(checkAlias(ld("Book"), "ISBN:9780140449136"), null, "schemes are case-insensitive");
  });

  it("lists every entry resolved, JSON-LD types first", () => {
    const list = listTypes();
    assert.equal(list[0].type, "Place", "the abstract roots are left out");
    assert.ok(list.some((t) => t.type === "VideoGame" && t.identity.length === 4));
    assert.ok(list.some((t) => t.type === "Wine" && t.key === "wine" && t.chain.includes("Product")), "wine is a product (plans/42)");
    assert.equal(checkAlias(ld("Book"), "apple:364709193"), null);
    assert.equal(resolve(ld("Book")).display.ratio, "2 / 3", "covers are tall");
    assert.equal(resolve(ld("SoftwareApplication")).display.frame, false, "an app's icon is its own frame");
    assert.ok(list.some((t) => t.type === "text/vnd.menagerie.colors"));
  });

  it("merges display field by field up the chain, over the defaults (plans/20)", () => {
    assert.deepEqual(resolve(ld("Restaurant")).display, { view: null, preview: "image", align: "center", frame: true, caption: "start", ratio: "1 / 1", size: "medium", pane: "side", surface: "tinted" });
    const marble = resolve({ media_type: "application/vnd.menagerie.marble+json" }).display;
    assert.equal(marble.view, "grid");
    assert.equal(marble.frame, false);
    assert.equal(marble.caption, "center");
    assert.equal(marble.preview, "image", "unset fields fall back to the defaults");
    assert.equal(resolve({ media_type: "text/markdown" }).display.preview, "text");
  });

  it("covers a whole major type through its wildcard entry, as fonts", () => {
    const font = resolve({ media_type: "font/woff2" });
    assert.equal(font.label, "Font");
    assert.equal(font.display.align, "top-left");
    assert.equal(font.known, true);
  });

  it("describes a thing by its name and its type's card fields", () => {
    const book = { media_type: "application/ld+json", subtype: "Book", title: "Tigana", body: JSON.stringify({ "@type": "Book", name: "Tigana", author: { "@type": "Person", name: "Guy Gavriel Kay" }, datePublished: "1990-08-01", description: " A kingdom's name, stolen. " }) };
    assert.deepEqual(describeEntity(book), { title: "Tigana", subtitle: "Guy Gavriel Kay · 1990", description: "A kingdom's name, stolen." });
    const film = { media_type: "application/ld+json", subtype: "Movie", body: JSON.stringify({ name: "The Innocents", actor: [{ name: "Deborah Kerr" }, { name: "Peter Wyngarde" }], datePublished: "1961" }) };
    assert.deepEqual(describeEntity(film), { title: "The Innocents", subtitle: "Deborah Kerr, Peter Wyngarde · 1961", description: null });
    assert.deepEqual(describeEntity({ media_type: "text/plain", title: "dotfiles", body: "not json" }), { title: "dotfiles", subtitle: null, description: null });
  });
});
