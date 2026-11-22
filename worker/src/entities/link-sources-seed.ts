import type { LinkSource } from "./link-sources";

// The sources migrations 0021, 0022, and 0034 seed link_source with (plans/56, plans/68). The table is
// the record; this copy serves a request made before the table is read, and
// tests hold the two equal. No imports beyond types, so
// scripts/link-sources-sql.mjs can print the migration's rows from it.

/** Where a thing's own website ranks for "About", among the sources. */
export const WEB_ABOUT_RANK = 40;

const PLACE = ["Place"];
const COUNTRY_TLD = "(?:[a-z]{2,3}|co\\.[a-z]{2}|com\\.[a-z]{2})";

export const SEED_SOURCES: LinkSource[] = [
  {
    kind: "google-kg",
    site: "Google",
    rules: [{ host: "^(?:www\\.|m\\.)?google\\.com$", path: "^/(?:search|knowledgegraphshares)$", query: { kgmid: "^(?<kgmid>/[gm]/[0-9a-z_]+)$" }, flags: "i", url: "https://www.google.com/search?kgmid={kgmid}", id: "{kgmid}" }],
    types: null,
    read: { image_meta: "twitter:image", reject_title: "(^|\\s-\\s)Google Search$" },
    rating_scale: 5,
    about_rank: 20,
    position: 10,
    wikidata_property: "P646",
    title_pattern: null,
  },
  {
    kind: "google-maps",
    site: "Google Maps",
    rules: [{ extract: "google-maps", url: "https://maps.google.com/?cid={cid}" }],
    types: PLACE,
    read: { reader: "google-maps" },
    rating_scale: 5,
    about_rank: null,
    position: 20,
    wikidata_property: null,
    title_pattern: null,
  },
  {
    kind: "yelp",
    site: "Yelp",
    rules: [{ host: "^(?:www\\.|m\\.)?yelp\\.com$", path: "^/biz/(?<biz>[^/?#]+)", url: "https://www.yelp.com/biz/{biz}" }],
    types: PLACE,
    read: {},
    rating_scale: 5,
    about_rank: 50,
    position: 30,
    wikidata_property: null,
    title_pattern: "^(?<title>.+?)(?: - [^-]+, [A-Z]{2})?(?: - Yelp)?$",
  },
  {
    kind: "tripadvisor",
    site: "Tripadvisor",
    rules: [
      {
        host: `^(?:www\\.|m\\.)?tripadvisor\\.${COUNTRY_TLD}$`,
        path: "^/(?<type>Restaurant|Hotel|Attraction)_Review-g(?<geo>\\d+)-d(?<id>\\d+)-Reviews(?:-or\\d+)?-(?<name>[^/.?#]+)\\.html",
        url: "https://www.tripadvisor.com/{type}_Review-g{geo}-d{id}-Reviews-{name}.html",
      },
      { host: `^(?:www\\.|m\\.)?tripadvisor\\.${COUNTRY_TLD}$`, path: "^/(?<type>Restaurant|Hotel|Attraction)_Review-g(?<geo>\\d+)-d(?<id>\\d+)-Reviews(?:-or\\d+)?\\.html", url: "https://www.tripadvisor.com/{type}_Review-g{geo}-d{id}-Reviews.html" },
    ],
    types: PLACE,
    read: {},
    rating_scale: 5,
    about_rank: 55,
    position: 35,
    wikidata_property: null,
    title_pattern: null,
  },
  {
    kind: "opentable",
    site: "OpenTable",
    rules: [
      { host: `^(?:www\\.|m\\.)?(?<site>opentable\\.${COUNTRY_TLD})$`, path: "^/r/(?<slug>[a-z0-9-]+)", flags: "i", lower: ["slug"], url: "https://www.{site}/r/{slug}" },
      { host: `^(?:www\\.|m\\.)?(?<site>opentable\\.${COUNTRY_TLD})$`, path: "^/restaurant/profile/(?<id>\\d+)", url: "https://www.{site}/restaurant/profile/{id}" },
      // A restaurant's own page at the root, /passionfish-pacific-grove (migration 0022). Slugs carry a hyphen; the site's own hyphenated pages and city lists are not restaurants.
      {
        host: `^(?:www\\.|m\\.)?(?<site>opentable\\.${COUNTRY_TLD})$`,
        path: "^/(?!(?:gift-cards|dining-rewards|privacy-policy|terms-of-use|cookie-policy|restaurant-owners)/?$)(?![^/]*-restaurants/?$)(?<slug>[a-z0-9]+-[a-z0-9-]+)/?$",
        flags: "i",
        lower: ["slug"],
        url: "https://www.{site}/{slug}",
      },
    ],
    types: PLACE,
    read: {},
    rating_scale: 5,
    about_rank: 57,
    position: 36,
    wikidata_property: null,
    title_pattern: null,
  },
  {
    kind: "wikipedia",
    site: "Wikipedia",
    rules: [{ host: "^(?<lang>[a-z]{2,3}(?:-[a-z]+)?)\\.(?:m\\.)?wikipedia\\.org$", path: "^/wiki/(?<page>[^?#]+)", url: "https://{lang}.wikipedia.org/wiki/{page}" }],
    types: null,
    read: { reader: "wikipedia" },
    rating_scale: 5,
    about_rank: 10,
    position: 40,
    wikidata_property: null,
    title_pattern: null,
  },
  {
    kind: "imdb",
    site: "IMDb",
    rules: [
      { host: "^(?:www\\.|m\\.)?imdb\\.com$", path: "^/title/(?<tt>tt\\d{7,8})", url: "https://www.imdb.com/title/{tt}/", alias: "imdb:{tt}", id: "{tt}" },
      // A person's page (plans/68): the nm id is a Person's identifier, and Wikidata's P345 holds it too.
      { host: "^(?:www\\.|m\\.)?imdb\\.com$", path: "^/name/(?<nm>nm\\d{7,8})", url: "https://www.imdb.com/name/{nm}/", alias: "imdb:{nm}", id: "{nm}" },
    ],
    types: null,
    read: { title_rating: "^(?<title>.*?)\\s*⭐\\s*(?<rating>\\d+(?:\\.\\d)?)\\s*(?:\\|.*)?$" },
    rating_scale: 10,
    about_rank: 60,
    position: 50,
    wikidata_property: "P345",
    title_pattern: null,
  },
  // Films' review and archive sites (plans/68, decision 5), each joined to its film through Wikidata.
  {
    kind: "rottentomatoes",
    site: "Rotten Tomatoes",
    rules: [{ host: "^(?:www\\.)?rottentomatoes\\.com$", path: "^/(?<kind>m|tv)/(?<slug>[a-z0-9_-]+)", flags: "i", lower: ["kind", "slug"], url: "https://www.rottentomatoes.com/{kind}/{slug}", id: "{kind}/{slug}" }],
    types: ["Movie", "TVSeries"],
    read: {},
    rating_scale: 5,
    about_rank: 65,
    position: 55,
    wikidata_property: "P1258",
    title_pattern: "^(?<title>.+?)(?: \\| Rotten Tomatoes)?$",
  },
  {
    kind: "tcm",
    site: "TCM",
    rules: [
      { host: "^(?:www\\.)?tcm\\.com$", path: "^/watchtcm/titles/(?<n>\\d+)", url: "https://www.tcm.com/watchtcm/titles/{n}", id: "{n}" },
      // The film database's form; a guess until one of its pages is read (plans/68, decision 5).
      { host: "^(?:www\\.)?tcm\\.com$", path: "^/tcmdb/title/(?<n>\\d+)(?:/(?<slug>[a-z0-9-]+))?", flags: "i", lower: ["slug"], url: "https://www.tcm.com/tcmdb/title/{n}/{slug}", id: "{n}" },
    ],
    types: ["Movie"],
    read: {},
    rating_scale: 5,
    about_rank: 66,
    position: 56,
    wikidata_property: "P2631",
    title_pattern: "^(?:Watch )?(?<title>.+?)(?: \\| TCM)?$",
  },
  {
    kind: "openlibrary",
    site: "Open Library",
    rules: [
      { host: "^(?:www\\.)?openlibrary\\.org$", path: "^/works/(?<id>OL\\d+W)", url: "https://openlibrary.org/works/{id}", alias: "olwork:{id}", id: "{id}" },
      { host: "^(?:www\\.)?openlibrary\\.org$", path: "^/books/(?<id>OL\\d+M)", url: "https://openlibrary.org/books/{id}", id: "{id}" },
    ],
    types: null,
    read: {},
    rating_scale: 5,
    about_rank: 30,
    position: 60,
    wikidata_property: "P648",
    title_pattern: null,
  },
];
