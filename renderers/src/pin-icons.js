// The kind of a map pin and how it is drawn (plans/36): a glyph for what the
// place is, read from its own data, on a disc colored by family. Nothing is
// stored; the product sends the map what it always sent.
import { chain, resolve } from "../../spec/catalog/index.js";
import { PATHS, VIEW_BOX } from "./pin-icons.generated.js";

/** A schema.org type (or an ancestor, nearest first) to a kind. Place itself maps to nothing on purpose: a Google place says more in its own data. */
const SCHEMA = {
  Restaurant: "restaurant", FastFoodRestaurant: "restaurant", FoodEstablishment: "restaurant", CafeOrCoffeeShop: "cafe", Bar: "bar", BarOrPub: "bar", Brewery: "bar", Winery: "bar",
  Bakery: "bakery", IceCreamShop: "bakery", GroceryStore: "grocery", Store: "shop", Park: "park", Playground: "park", Beach: "beach", Campground: "camp", Mountain: "trail", Landform: "trail",
  LodgingBusiness: "hotel", Museum: "museum", TouristAttraction: "attraction", TouristDestination: "attraction", LandmarksOrHistoricalBuildings: "attraction", MovieTheater: "theater",
  EntertainmentBusiness: "theater", Stadium: "stadium", SportsActivityLocation: "stadium", AdministrativeArea: "city", Residence: "home", Accommodation: "home",
};

/** A Google place type (`primaryType` or one of `types`) to a kind; a suffix rule catches the long tail (`ramen_restaurant`, `shoe_store`, `train_station`). */
const GOOGLE = {
  restaurant: "restaurant", meal_takeaway: "restaurant", meal_delivery: "restaurant", food_court: "restaurant", diner: "restaurant", steak_house: "restaurant",
  cafe: "cafe", coffee_shop: "cafe", tea_house: "cafe", cat_cafe: "cafe", dog_cafe: "cafe",
  bar: "bar", pub: "bar", wine_bar: "bar", brewery: "bar", night_club: "bar", bar_and_grill: "bar",
  bakery: "bakery", ice_cream_shop: "bakery", dessert_shop: "bakery", candy_store: "bakery", chocolate_shop: "bakery", donut_shop: "bakery", confectionery: "bakery",
  grocery_store: "grocery", supermarket: "grocery", market: "grocery", convenience_store: "grocery", food_store: "grocery", liquor_store: "grocery", butcher_shop: "grocery",
  store: "shop", shopping_mall: "shop", shop: "shop",
  park: "park", national_park: "park", state_park: "park", garden: "park", botanical_garden: "park", dog_park: "park", playground: "park", picnic_ground: "park", plaza: "park",
  hiking_area: "trail", ski_resort: "trail", natural_feature: "trail", off_roading_area: "trail",
  beach: "beach", campground: "camp", rv_park: "camp", camping_cabin: "camp",
  hotel: "hotel", lodging: "hotel", motel: "hotel", hostel: "hotel", resort_hotel: "hotel", bed_and_breakfast: "hotel", inn: "hotel", guest_house: "hotel", extended_stay_hotel: "hotel",
  museum: "museum", art_gallery: "museum", cultural_landmark: "museum", historical_place: "museum",
  tourist_attraction: "attraction", historical_landmark: "attraction", monument: "attraction", observation_deck: "attraction", visitor_center: "attraction", zoo: "attraction",
  aquarium: "attraction", amusement_park: "attraction", water_park: "attraction", ferris_wheel: "attraction",
  movie_theater: "theater", performing_arts_theater: "theater", concert_hall: "theater", opera_house: "theater", comedy_club: "theater", auditorium: "theater",
  stadium: "stadium", arena: "stadium", sports_complex: "stadium", golf_course: "stadium", swimming_pool: "stadium", ice_skating_rink: "stadium", bowling_alley: "stadium",
  gym: "gym", fitness_center: "gym", yoga_studio: "gym", spa: "gym", wellness_center: "gym",
  library: "school", school: "school", university: "school", primary_school: "school", secondary_school: "school",
  church: "worship", mosque: "worship", synagogue: "worship", hindu_temple: "worship", place_of_worship: "worship",
  airport: "airport", international_airport: "airport", heliport: "airport",
  transit_station: "transit", bus_stop: "transit", ferry_terminal: "transit", transit_depot: "transit",
  hospital: "health", doctor: "health", dentist: "health", pharmacy: "health", drugstore: "health",
  locality: "city", sublocality: "city", city: "city", country: "city", neighborhood: "city",
};
const SUFFIX = [["_restaurant", "restaurant"], ["_store", "shop"], ["_shop", "shop"], ["_station", "transit"], ["_school", "school"], ["_hotel", "hotel"], ["_park", "park"], ["_museum", "museum"]];
const AREA = /^administrative_area_level_\d$/;

/** The catalog's icon names to the pin kinds that draw them. */
const CATALOG = { tag: "product", star: "event", person: "person", recipe: "recipe", text: "text", image: "image", link: "link", code: "code", game: "game", map: "map", palette: "palette", marble: "marble", collections: "thing" };

const FAMILY = {
  food: "#c2410c", shop: "#6d28d9", outdoors: "#15803d", lodging: "#1d4ed8", culture: "#be185d", travel: "#475569", health: "#0f766e", stone: "#44403c", place: "#1f5a3f", product: "#b45309",
};
const COLORS = {
  place: FAMILY.place, restaurant: FAMILY.food, cafe: FAMILY.food, bar: FAMILY.food, bakery: FAMILY.food, grocery: FAMILY.food, shop: FAMILY.shop,
  park: FAMILY.outdoors, trail: FAMILY.outdoors, beach: FAMILY.outdoors, camp: FAMILY.outdoors, hotel: FAMILY.lodging,
  museum: FAMILY.culture, attraction: FAMILY.culture, theater: FAMILY.culture, stadium: FAMILY.culture, worship: FAMILY.culture, school: FAMILY.culture,
  airport: FAMILY.travel, transit: FAMILY.travel, health: FAMILY.health, gym: FAMILY.health, city: FAMILY.stone, home: FAMILY.stone,
  product: FAMILY.product, event: FAMILY.culture, person: FAMILY.culture, recipe: FAMILY.food,
  text: FAMILY.stone, image: FAMILY.stone, link: FAMILY.stone, code: FAMILY.stone, game: FAMILY.stone, map: FAMILY.stone, palette: FAMILY.stone, marble: FAMILY.stone, thing: FAMILY.stone,
};

/** Every kind a pin can be; each has a glyph and a color. */
export const KINDS = Object.keys(COLORS);

/** The kind a Google place type names, or null. */
function googleKind(token) {
  const t = String(token ?? "").toLowerCase();
  if (GOOGLE[t]) return GOOGLE[t];
  if (AREA.test(t)) return "city";
  for (const [suffix, kind] of SUFFIX) if (t.endsWith(suffix)) return kind;
  return null;
}

const list = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);

/**
 * The kind of pin for a thing: its schema.org type (and ancestors), then
 * Google's primary type and keywords, then the catalog's icon for its type,
 * then the location pin.
 * @param {Record<string, unknown> | null} ld the parsed body, when it is JSON-LD
 * @param {{ media_type: string; subtype?: string | null }} ref
 * @returns {string}
 */
export function pinKind(ld, ref) {
  const types = [...list(ld?.["@type"]), ...(ref.subtype ? [ref.subtype] : [])];
  for (const t of types) for (const a of chain(String(t))) if (SCHEMA[a]) return SCHEMA[a];
  for (const t of [...list(ld?.additionalType), ...list(ld?.keywords)]) {
    const k = googleKind(t);
    if (k) return k;
  }
  const resolved = resolve({ media_type: ref.media_type, subtype: ref.subtype ?? (types[0] ? String(types[0]) : null) });
  if (resolved.key === "place") return "place";
  return CATALOG[resolved.icon] ?? "place";
}

/** The disc color for a kind; an unknown kind draws as a place. */
export function pinColor(kind) {
  return COLORS[kind] ?? COLORS.place;
}

/** The pin's size in CSS pixels; images draw at twice that. */
export const PIN_SIZE = 26;

/**
 * One pin as image data for `map.addImage`: a white ring, a colored disc,
 * the glyph in white. Drawn at 2× so it stays crisp on a retina screen.
 * @param {string} kind
 * @param {string} [color] a feature's own color, when it names one
 */
export function pinImage(kind, color) {
  const scale = 2;
  const size = PIN_SIZE * scale;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  const c = size / 2;
  ctx.beginPath();
  ctx.arc(c, c, c, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(c, c, c - 2 * scale, 0, Math.PI * 2);
  ctx.fillStyle = color ?? pinColor(kind);
  ctx.fill();
  const glyph = 15 * scale;
  const k = glyph / VIEW_BOX;
  ctx.save();
  // Material Symbols paths sit in a 0 -960 960 960 box; move its center to the disc's.
  ctx.translate(c - glyph / 2, c + glyph / 2);
  ctx.scale(k, k);
  ctx.fillStyle = "#fff";
  ctx.fill(new Path2D(PATHS[kind] ?? PATHS.place));
  ctx.restore();
  return { image: ctx.getImageData(0, 0, size, size), pixelRatio: scale };
}
