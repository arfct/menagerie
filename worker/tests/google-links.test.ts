import { describe, expect, it } from "vitest";
import { cidOf, expandGoogleLink, googlePhoto, isGoogleLink, isGoogleShortLink, mapsPageUrl, parseGoogleUrl, readMapsPreview, sameName } from "../src/resolvers/google";

// Plan 38: every form a Google link for a place takes, short links expanded
// from their redirects alone, and the link preview of a Maps page read and
// checked.

const SHUKETTE_LONG = "https://maps.google.com?q=Shukette,+230+9th+Ave,+New+York,+NY+10001&ftid=0x89c259a8a3d9a6b9:0xa91f343a1ae86384&entry=gps&shh=CAE";
const DIMG = "https://dimg-pa.googleapis.com/ic/CsgBaHR0cHM6Ly9saDMuZ29vZ2xldXNlcmNvbnRlbnQuY29tL2dyYXNzLWNzL0FBQmttTGZzcl9yNk1lWUdYM3ZkT0NiYVBfamY4WnRaY24tQkpiZTRyc1poVGZWaFB0MXE0YkU3NFFWVWVhYTdFLVV4SjRmdUFYZzV0MktZSjQzSDlZNGdZdUJaS01JdmxpN0txVm5mYzZObVA2R2Zjc0tPbDhnVmFYeW1DSnZPR1d6T0d0ZnRDS1FQM2c9dzIwMy1oMjAzLWstbm8KxgFodHRwczovL2xoMy5nb29nbGV1c2VyY29udGVudC5jb20vZ3Jhc3MtY3MvQUFCa21MZDN6MHpCaFpMTlVnbVFPMzg0RjYwekczNHlYOHFRSzBRVDI2Q2JvU2NlRlBNOUF5bXZtTGozRldQNW5SU3c3UkZVUndCTjE5elZpUVU3OVJyYl9BaF83REVrVHYycHdOdTlBLWk3QzR0TmtrQmYzb2c1Qk5oZDBwRjVCM01aV3hGX1N0U0U9dzIwMy1oMzYwLWstbm8KzgFodHRwczovL2xoMy5nb29nbGV1c2VyY29udGVudC5jb20vZ3Jhc3MtY3MvQUFCa21MY3hNSlFObzdVb2UtbEhCS3piN2tqaTlKRHF0Ym1tNHI3OUtHN1pkU0lSREpXd0x5RGZBb29QVDhyLUVlT1pSaWRWdHA5ZEE1dDlSQ3lYVTU1SWFRTmZBNHdQcUlJUnJNeFZnYzRPLUFMVVMwdTJ2NS1XbzBjNXBJMm9ySy1OMDFkQWhoaTFNejlpOE9EQj13MjAzLWgyNjktay1ubwpHaHR0cHM6Ly93d3cuZ3N0YXRpYy5jb20vbWFwcy9zaGFyaW5nL2dyaWRfcHJldmlldy9zZWVfbW9yZV9xdWFkcmFudC5wbmcghAcohAc=.png?sig=AN2pC3VYaxSmEOvHaYFnHiRfdqMp&lc=false";

describe("Google link forms", () => {
  it("knows the short links, and nothing else, as short links", () => {
    for (const s of ["https://maps.app.goo.gl/TMdWtF6Rg1BwnHx27?g_st=ic", "https://maps.app.goo.gl/abc", "https://goo.gl/maps/Bf2fwRFwUjv3ZZXY7", "https://g.co/kgs/AbCdEf1", "https://share.google/Xyz123"]) expect(isGoogleShortLink(s), s).toBe(true);
    for (const s of ["https://goo.gl/other", "https://g.co/doodle", "https://maps.google.com/?cid=1", "https://example.com/maps"]) expect(isGoogleShortLink(s), s).toBe(false);
  });

  it("reads the name, address, and customer id from a Maps app share's long form", () => {
    expect(parseGoogleUrl(SHUKETTE_LONG)).toEqual({ name: "Shukette", address: "230 9th Ave, New York, NY 10001", cid: "12186516540852036484" });
    expect(mapsPageUrl("12186516540852036484")).toBe("https://maps.google.com/?cid=12186516540852036484");
  });

  it("reads a place URL's name, its exact point over the map's center, and its ids from the data blob", () => {
    const url = "https://www.google.com/maps/place/Lucali/@40.6818,-73.9998,17z/data=!3m1!4b1!4m6!3m5!1s0x89c25a4e6a3a3a3b:0x6e5e6b6b6b6b6b6b!8m2!3d40.6817995!4d-73.9997761!16s%2Fg%2F1tdvlk7m?entry=ttu";
    expect(parseGoogleUrl(url)).toEqual({ name: "Lucali", lat: 40.6817995, lng: -73.9997761, cid: BigInt("0x6e5e6b6b6b6b6b6b").toString(), kgmid: "/g/1tdvlk7m" });
  });

  it("reads every other form: cid, place ids, coordinates, Search ids, country domains, and Firebase links", () => {
    expect(parseGoogleUrl("https://maps.google.com/?cid=10281119596374313554")).toEqual({ cid: "10281119596374313554" });
    expect(parseGoogleUrl("https://www.google.com/maps?cid=42")).toEqual({ cid: "42" });
    expect(parseGoogleUrl("https://www.google.com/maps/search/?api=1&query=Sey+Coffee&query_place_id=ChIJsey123")).toEqual({ name: "Sey Coffee", placeId: "ChIJsey123" });
    expect(parseGoogleUrl("https://www.google.com/maps/place/?q=place_id:ChIJuabZo6hZwokRhGPoGjo0H6k")).toEqual({ placeId: "ChIJuabZo6hZwokRhGPoGjo0H6k" });
    expect(parseGoogleUrl("https://maps.google.com/maps?q=40.7,-73.9")).toEqual({ lat: 40.7, lng: -73.9 });
    expect(parseGoogleUrl("https://www.google.com/maps/@40.7128,-74.006,14z")).toEqual({ lat: 40.7128, lng: -74.006 });
    expect(parseGoogleUrl("https://www.google.co.uk/maps/place/Dishoom+Covent+Garden/@51.51,-0.12,17z")).toEqual({ name: "Dishoom Covent Garden", lat: 51.51, lng: -0.12 });
    expect(parseGoogleUrl("https://www.google.com/search?q=shukette&kgmid=/g/11j2w5n4x2")).toEqual({ name: "shukette", kgmid: "/g/11j2w5n4x2" });
    expect(parseGoogleUrl("https://www.google.com/search?q=shukette&ludocid=12186516540852036484")).toEqual({ name: "shukette", cid: "12186516540852036484" });
    expect(parseGoogleUrl(`https://maps.app.goo.gl/?link=${encodeURIComponent(SHUKETTE_LONG)}&apn=com.google.android.apps.maps`)).toMatchObject({ name: "Shukette", cid: "12186516540852036484" });
    // A plain search names no place; another site's /maps is not Google's.
    expect(parseGoogleUrl("https://www.google.com/search?q=pizza")).toBeNull();
    expect(parseGoogleUrl("https://example.com/maps/place/Lucali")).toBeNull();
    expect(isGoogleLink("https://maps.app.goo.gl/abc")).toBe(true);
    expect(cidOf("https://maps.google.com/?cid=1")).toBe("1");
  });
});

describe("expanding a short link", () => {
  const redirects = (table: Record<string, string>, log: string[] = []): typeof fetch => async (input) => {
    const url = String(input);
    log.push(url);
    const to = table[url];
    return to ? new Response(null, { status: 302, headers: { location: to } }) : new Response("page", { status: 200 });
  };

  it("follows the redirects to the first Google URL that names a place, and never loads it", async () => {
    const log: string[] = [];
    const got = await expandGoogleLink("https://maps.app.goo.gl/TMdWtF6Rg1BwnHx27?g_st=ic", redirects({ "https://maps.app.goo.gl/TMdWtF6Rg1BwnHx27?g_st=ic": SHUKETTE_LONG }, log));
    // The address as a URL writes it, with the path's slash.
    expect(got).toBe(new URL(SHUKETTE_LONG).toString());
    expect(log).toEqual(["https://maps.app.goo.gl/TMdWtF6Rg1BwnHx27?g_st=ic"]);
  });

  it("goes through Google's own hops, and stops at a wall, a dead link, or a chain that leaves Google", async () => {
    const kg = await expandGoogleLink("https://g.co/kgs/AbCdEf1", redirects({ "https://g.co/kgs/AbCdEf1": "https://www.google.com/share.google?q=x", "https://www.google.com/share.google?q=x": "https://www.google.com/search?q=Lucali&kgmid=/g/1tdvlk7m" }));
    expect(kg).toBe("https://www.google.com/search?q=Lucali&kgmid=/g/1tdvlk7m");
    expect(await expandGoogleLink("https://maps.app.goo.gl/x", redirects({ "https://maps.app.goo.gl/x": "https://www.google.com/sorry/index?continue=…" }))).toBeNull();
    expect(await expandGoogleLink("https://goo.gl/maps/gone", redirects({}))).toBeNull();
    expect(await expandGoogleLink("https://share.google/x", redirects({ "https://share.google/x": "https://evil.example/maps?cid=1" }))).toBeNull();
  });
});

describe("a Maps page's link preview", () => {
  it("reads the name, rating, count, and category from the title, the address from the description, and the photo out of Google's proxy", () => {
    const p = readMapsPreview({ "og:title": "Shukette · 4.8★(4981) · Middle Eastern restaurant", "og:description": "230 9th Ave, New York, NY 10001", "og:image": DIMG });
    expect(p).toMatchObject({ name: "Shukette", rating: 4.8, ratingCount: 4981, category: "Middle Eastern restaurant", address: "230 9th Ave, New York, NY 10001" });
    expect(p!.image).toMatch(/^https:\/\/lh3\.googleusercontent\.com\/grass-cs\/AABkmLfsr_r6/);
  });

  it("takes titles without a rating, with an address in the category's place, and counts written short", () => {
    expect(readMapsPreview({ "og:title": "Google Sydney - Pirrama Road · Ground Floor/48 Pirrama Rd, Pyrmont NSW 2009, Australia" })).toEqual({ name: "Google Sydney - Pirrama Road", address: "Ground Floor/48 Pirrama Rd, Pyrmont NSW 2009, Australia" });
    expect(readMapsPreview({ "og:title": "Lucali · 4.6★(3.1K) · Pizza restaurant" })).toMatchObject({ rating: 4.6, ratingCount: 3100 });
    expect(readMapsPreview({ "og:title": "Joe's · 4.5★(12,345)" })).toMatchObject({ rating: 4.5, ratingCount: 12345 });
  });

  it("reads nothing from Google's generic preview, and lends no picture but Google's own photos", () => {
    expect(readMapsPreview({ "og:title": "Google Maps", "og:image": "https://maps.google.com/maps/api/staticmap?center=1,2" })).toBeNull();
    expect(readMapsPreview({ "og:title": "", "og:image": "//www.google.com/maps/about/images/icons/maps_512dp.png" })).toBeNull();
    expect(googlePhoto("https://maps.google.com/maps/api/staticmap?center=1,2")).toBeNull();
    expect(googlePhoto("https://evil.example/photo.jpg")).toBeNull();
    expect(googlePhoto("https://lh3.googleusercontent.com/gps-cs-s/abc=w800-k-no")).toBe("https://lh3.googleusercontent.com/gps-cs-s/abc=w800-k-no");
    expect(googlePhoto("//lh5.ggpht.com/p/xyz")).toBe("https://lh5.ggpht.com/p/xyz");
    expect(readMapsPreview({ "og:title": "Spot · 4.1★(20)", "og:description": "Find local businesses, view maps and get driving directions in Google Maps." })!.address).toBeUndefined();
  });

  it("matches names loosely enough for a branch suffix, and no looser", () => {
    expect(sameName("Shukette", "shukette")).toBe(true);
    expect(sameName("Joe's Pizza", "Joe’s Pizza Broadway")).toBe(true);
    expect(sameName("Shukette", "Shuka")).toBe(false);
  });
});
