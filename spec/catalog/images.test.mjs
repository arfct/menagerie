import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sizedImage } from "./index.js";

describe("sizedImage", () => {
  it("asks IMDb for a width instead of the original", () => {
    assert.equal(sizedImage("https://m.media-amazon.com/images/M/MV5BMzI3NTYw@@._V1_.jpg", 640), "https://m.media-amazon.com/images/M/MV5BMzI3NTYw@@._V1_UX640_.jpg");
  });

  it("asks IMDb for a width after a crop, and leaves URLs that already name a size", () => {
    assert.equal(sizedImage("https://m.media-amazon.com/images/M/MV5BZjky@._V1_CR201,0,1242,1242_.jpg", 640), "https://m.media-amazon.com/images/M/MV5BZjky@._V1_CR201,0,1242,1242_UX640_.jpg");
    const sized = "https://m.media-amazon.com/images/M/MV5BZjky@._V1_QL75_UX380_CR0,1,380,562_.jpg";
    assert.equal(sizedImage(sized, 640), sized);
  });

  it("shrinks Amazon product images only when they are larger than asked", () => {
    assert.equal(sizedImage("https://m.media-amazon.com/images/I/71abc._AC_SL1500_.jpg", 640), "https://m.media-amazon.com/images/I/71abc._AC_SL640_.jpg");
    assert.equal(sizedImage("https://m.media-amazon.com/images/I/51uGZ._SL500_.jpg", 640), "https://m.media-amazon.com/images/I/51uGZ._SL500_.jpg");
  });

  it("asks Wikimedia Commons for the largest step at or under the width", () => {
    assert.equal(sizedImage("https://commons.wikimedia.org/wiki/Special:FilePath/Dan%20Stevens.jpg?width=400", 640), "https://commons.wikimedia.org/wiki/Special:FilePath/Dan%20Stevens.jpg?width=500");
    assert.equal(sizedImage("https://commons.wikimedia.org/wiki/Special:FilePath/X.jpg", 1000), "https://commons.wikimedia.org/wiki/Special:FilePath/X.jpg?width=960");
  });

  it("drops tracking from Wikipedia uploads and keeps the path", () => {
    assert.equal(sizedImage("https://upload.wikimedia.org/wikipedia/en/6/61/Poster.png?utm_source=en.wikipedia.org", 640), "https://upload.wikimedia.org/wikipedia/en/6/61/Poster.png");
  });

  it("passes other hosts and unparseable strings through unchanged", () => {
    for (const url of ["https://covers.openlibrary.org/b/id/14647238-L.jpg", "https://example.com/a.jpg?utm_source=x", "not a url"]) assert.equal(sizedImage(url, 640), url);
  });
});
