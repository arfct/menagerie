import Foundation

// The Gallery (plans/11, plans/76): the types the field has an object for,
// which of the person's things are of each, and the messages of the page that
// draws the field (renderers/src/README.md, "The gallery page").

/// A type with an object in the field, by the key worker/app/lib/gallery/types.ts gives it.
public struct GalleryType: Sendable, Equatable, Identifiable {
    public let key: String
    public let title: String
    /// An SF Symbol.
    public let symbol: String
    public let about: String
    /// The classes and media types that are this type, from spec/catalog/types.json.
    public let holds: Set<String>

    public var id: String { key }
    /// Whether anything can be saved as this type yet.
    public var canSave: Bool { !holds.isEmpty }

    init(_ key: String, _ title: String, symbol: String, about: String, holds: Set<String>) {
        self.key = key
        self.title = title
        self.symbol = symbol
        self.about = about
        self.holds = holds
    }

    public static func named(_ key: String) -> GalleryType? { all.first { $0.key == key } }

    /// The type a thing is, or nil when the field has no object for it.
    /// A class added to the catalog after this build is found by its ancestors.
    public static func of(_ entity: Entity, in catalog: TypeCatalog = TypeCatalog()) -> GalleryType? {
        let mediaType = entity.mediaType.split(separator: ";").first.map { $0.trimmingCharacters(in: .whitespaces).lowercased() } ?? ""
        guard mediaType == "application/ld+json" else {
            let family = (mediaType.split(separator: "/").first.map(String.init) ?? "") + "/*"
            return all.first { $0.holds.contains(mediaType) } ?? all.first { $0.holds.contains(family) }
        }
        guard let subtype = entity.subtype else { return nil }
        if let type = all.first(where: { $0.holds.contains(subtype) }) { return type }
        guard let entry = catalog.types.first(where: { $0.type == subtype }) else { return nil }
        for ancestor in entry.chain {
            // A type of its own that has no object is not drawn as its parent.
            if let key = catalog.types.first(where: { $0.type == ancestor })?.key { return named(key == "link" ? "bookmark" : key) }
        }
        return nil
    }

    /// In the field's order. Tests hold this to the website's gallery and the type catalog.
    public static let all: [GalleryType] = [
        GalleryType("place", "Places", symbol: "mappin.and.ellipse",
                    about: "Restaurants, shops, parks, and anywhere else, with the address, the hours, and a map.",
                    holds: ["Place", "FoodEstablishment", "Restaurant", "application/geo+json", "LocalBusiness",
                            "CafeOrCoffeeShop", "Bakery", "Bar", "BarOrPub", "Brewery", "Winery", "IceCreamShop",
                            "FastFoodRestaurant", "Store", "BookStore", "GroceryStore", "LodgingBusiness", "Hotel",
                            "Hostel", "BedAndBreakfast", "Campground", "EntertainmentBusiness", "MovieTheater",
                            "SportsActivityLocation", "TouristAttraction", "TouristDestination", "CivicStructure", "Park",
                            "Museum", "Beach", "Playground", "Stadium", "LandmarksOrHistoricalBuildings", "Landform",
                            "Mountain", "BodyOfWater", "AdministrativeArea", "City", "Country", "State", "Accommodation",
                            "Residence"]),
        GalleryType("film", "Films", symbol: "film",
                    about: "One record per film, with the year, the director, and where to watch it.",
                    holds: ["Movie"]),
        GalleryType("music", "Music", symbol: "music.note",
                    about: "Albums, songs, and playlists, with the artist and a link to listen.",
                    holds: ["MusicRecording", "MusicAlbum"]),
        GalleryType("palette", "Palettes", symbol: "paintpalette",
                    about: "Colors as swatches, with the values to copy.",
                    holds: ["Palette", "text/vnd.menagerie.colors"]),
        GalleryType("recipe", "Recipes", symbol: "fork.knife",
                    about: "Ingredients and steps, set out to cook from.",
                    holds: ["Recipe"]),
        GalleryType("book", "Books", symbol: "books.vertical",
                    about: "One record per edition, with the cover, the author, and where you heard of it.",
                    holds: ["Book", "Audiobook"]),
        GalleryType("trail", "Routes", symbol: "map",
                    about: "Routes on a map, with the distance and the climb.",
                    holds: ["Route", "application/gpx+xml"]),
        GalleryType("prompt", "Prompts", symbol: "sparkles",
                    about: "Prompts and agent configurations, ready to copy.",
                    holds: ["Prompt", "text/vnd.menagerie.prompt"]),
        GalleryType("product", "Products", symbol: "shippingbox",
                    about: "Things you own or want, with the brand, the price, and where to get them.",
                    holds: ["Product", "IndividualProduct", "ProductModel", "Vehicle", "Car"]),
        GalleryType("app", "Apps", symbol: "square.grid.2x2",
                    about: "Apps and tools, with the platform and where to get them.",
                    holds: ["SoftwareApplication", "WebApplication", "MobileApplication"]),
        GalleryType("wine", "Wine", symbol: "wineglass",
                    about: "Bottles, with the producer, the vintage, and the grape.",
                    holds: ["Wine"]),
        GalleryType("bookmark", "Bookmarks", symbol: "bookmark",
                    about: "Links worth saving, with the page's title and preview.",
                    holds: ["WebPage", "text/uri-list"]),
        GalleryType("site", "Sites", symbol: "macwindow",
                    about: "Small HTML sites, saved whole and shown as they are.",
                    holds: ["text/html"]),
        GalleryType("contact", "Contacts", symbol: "person.crop.circle",
                    about: "People and their details, as a card.",
                    holds: ["Contact", "text/vcard"]),
        GalleryType("font", "Fonts", symbol: "textformat",
                    about: "Typefaces, kept as their files, shown by a specimen set from the top left.",
                    holds: ["Typeface", "font/*"]),
        GalleryType("workout", "Workouts", symbol: "dumbbell",
                    about: "Workouts, with the sets and the reps.",
                    holds: []),
        GalleryType("marble", "Marbles", symbol: "circle.circle",
                    about: "Glass marbles drawn from a color and a seed: swirls, cat's eyes, and ribbon cores. Make one, then shuffle until it's yours.",
                    holds: ["Marble", "application/vnd.menagerie.marble+json"]),
    ]
}

/// A thing of a type, where it was found first.
public struct GalleryThing: Sendable, Equatable, Identifiable {
    public let item: Item
    public let collection: String
    public var id: String { item.entity.id }
}

extension Library {
    /// The person's things by gallery type, each once however many of their
    /// own collections hold it, as `GET /me/types` counts them.
    public func gallery(_ catalog: TypeCatalog) -> [String: [GalleryThing]] {
        // Saved is always the person's own, so it says who they are with no connection.
        let me = collections.first { $0.kind == "saved" }?.owner.id
        var seen = Set<String>()
        var things: [String: [GalleryThing]] = [:]
        for summary in collections where me.map({ $0 == summary.owner.id }) ?? (summary.role == .admin) {
            for item in collection(summary.id)?.items ?? [] where seen.insert(item.entity.id).inserted {
                guard let type = GalleryType.of(item.entity, in: catalog) else { continue }
                things[type.key, default: []].append(GalleryThing(item: item, collection: summary.id))
            }
        }
        return things
    }
}

/// What the gallery page says to the app. Anything else is not a message.
public enum GalleryMessage: Equatable, Sendable {
    /// Listening; answer with `GalleryPage.params`.
    case ready
    /// The field is on screen.
    case rendered
    /// It can't draw here.
    case failed
    /// A type's object was tapped, or the floor.
    case selected(GalleryType?)

    public init?(_ body: Any) {
        guard let body = body as? [String: Any], body.count == 1, let (name, value) = body.first else { return nil }
        switch name {
        case "ready" where value as? Bool == true: self = .ready
        case "rendered" where value as? Bool == true: self = .rendered
        case "failed" where value as? Bool == true: self = .failed
        case "select":
            if value is NSNull {
                self = .selected(nil)
            } else if let key = value as? String, let type = GalleryType.named(key) {
                self = .selected(type)
            } else {
                return nil
            }
        default: return nil
        }
    }
}

/// The page on the render origin, and what the app hands it.
public struct GalleryPage: Equatable, Sendable {
    public let url: URL

    public init(origin: URL) { url = origin.appendingPathComponent("gallery") }

    /// Whether `other` is this page; its fragment and query are not part of the address asked for, so neither may be there.
    public func isPage(_ other: URL?) -> Bool { other?.absoluteString == url.absoluteString }

    /// Whether a message's frame is this page's origin. WebKit gives port 0 for a scheme's own port.
    public func isOrigin(scheme: String, host: String, port: Int) -> Bool {
        scheme == url.scheme && host == url.host && port == (url.port ?? 0)
    }

    /// The JSON for `window.menagerie.receive`. `center` is the middle of the clear part of the view, from the view's own middle.
    public static func params(counts: [String: Int], dark: Bool, center: CGPoint) -> String? {
        let types = GalleryType.all.reduce(into: [String: [String: Any]]()) { types, type in
            if let count = counts[type.key], count > 0 { types[type.key] = ["title": type.title, "count": count] }
        }
        var params: [String: Any] = ["types": types, "theme": dark ? "dark" : "light", "tokens": dark ? DesignTokens.dark : DesignTokens.light,
                                     "origin": ["x": Int(center.x.rounded()), "y": Int(center.y.rounded())]]
        #if targetEnvironment(simulator)
        // Its WebGL has no depth comparison (worker/app/lib/gallery/scene.ts).
        params["plainShadows"] = true
        #endif
        return json(params)
    }

    private static func json(_ value: [String: Any]) -> String? {
        (try? JSONSerialization.data(withJSONObject: value, options: .sortedKeys)).flatMap { String(data: $0, encoding: .utf8) }
    }
}
