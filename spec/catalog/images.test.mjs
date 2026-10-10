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

  it("sends a Commons original through FilePath, and leaves non-free uploads on their path", () => {
    assert.equal(sizedImage("https://upload.wikimedia.org/wikipedia/commons/3/38/Gal_Gadot_by_Gage_Skidmore_3.jpg", 640), "https://commons.wikimedia.org/wiki/Special:FilePath/Gal_Gadot_by_Gage_Skidmore_3.jpg?width=500");
    assert.equal(sizedImage("https://upload.wikimedia.org/wikipedia/en/6/61/Poster.png", 640), "https://upload.wikimedia.org/wikipedia/en/6/61/Poster.png");
  });

  it("brings a Cloudinary width down, and limits one that names none", () => {
    assert.equal(sizedImage("https://res.cloudinary.com/acme/image/upload/c_fill,w_3840,ar_4:3,g_center,f_auto/images/IMG_0316", 640), "https://res.cloudinary.com/acme/image/upload/c_fill,w_640,ar_4:3,g_center,f_auto/images/IMG_0316");
    assert.equal(sizedImage("https://res.cloudinary.com/acme/image/upload/w_300/a.jpg", 640), "https://res.cloudinary.com/acme/image/upload/w_300/a.jpg");
    assert.equal(sizedImage("https://res.cloudinary.com/acme/image/upload/v1705002904/images/a.jpg", 640), "https://res.cloudinary.com/acme/image/upload/c_limit,w_640/v1705002904/images/a.jpg");
  });

  it("asks Contentful for a width unless a smaller one is already asked", () => {
    assert.equal(sizedImage("https://images.ctfassets.net/space/asset/hash/Make-it-count.jpg", 640), "https://images.ctfassets.net/space/asset/hash/Make-it-count.jpg?w=640");
    assert.equal(sizedImage("https://images.ctfassets.net/space/asset/hash/a.jpg?w=320&fm=webp", 640), "https://images.ctfassets.net/space/asset/hash/a.jpg?w=320&fm=webp");
  });

  it("asks Google's photo hosts for the width, in place of the size they came with", () => {
    assert.equal(sizedImage("https://lh3.googleusercontent.com/grass-cs/AABkmLfsr=w203-h203-k-no", 640), "https://lh3.googleusercontent.com/grass-cs/AABkmLfsr=w640-k-no");
    assert.equal(sizedImage("https://lh3.googleusercontent.com/gps-cs-s/ANWiy9S5=w800-k-no", 640), "https://lh3.googleusercontent.com/gps-cs-s/ANWiy9S5=w640-k-no");
    assert.equal(sizedImage("https://lh5.ggpht.com/p/AF1QipN", 640), "https://lh5.ggpht.com/p/AF1QipN=w640-k-no");
    assert.equal(sizedImage("https://lh3.googleusercontent.com/a/photo=s0", 640), "https://lh3.googleusercontent.com/a/photo=w640-k-no");
  });

  it("passes other hosts and unparseable strings through unchanged", () => {
    for (const url of ["https://covers.openlibrary.org/b/id/14647238-L.jpg", "https://example.com/a.jpg?utm_source=x", "not a url"]) assert.equal(sizedImage(url, 640), url);
  });
});
