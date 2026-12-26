import Foundation

/// A type as `GET /types` describes it: the words and the fields every screen shows, so a type added on the server needs no release.
public struct CatalogType: Codable, Sendable, Equatable {
    public var type: String
    /// The word types of a kind share, such as `place`; not in a copy kept by an older build.
    public var key: String?
    public var label: String
    public var icon: String
    /// The JSON-LD fields shown under the name (plans/20).
    public var card: [String]
    /// The type and its ancestors, nearest first.
    public var chain: [String]
}

struct TypesResponse: Codable { var types: [CatalogType] }

/// `GET /renderers`: the render origin, and each registry entry by media type, or media type and class.
public struct RendererRegistry: Codable, Sendable, Equatable {
    public struct Entry: Codable, Sendable, Equatable {
        public var script: String?
        public var modes: [String]?
        /// `page`, or `frame` for a type that runs its own code.
        public var trust: String?
        /// Set on a script that isn't a module.
        public var source: String?
    }
    public var origin: String
    public var renderers: [String: Entry]
}

/// How the app draws a thing's own content (plans/76, The rule).
public enum Drawing: Sendable, Equatable {
    /// The item screen's own facts are the content: cards, links, images.
    case facts
    case map
    case text
    /// The registry's renderer, in a web view on the render origin.
    case web(origin: URL)
}

public struct TypeCatalog: Codable, Sendable, Equatable {
    public var types: [CatalogType]
    public var registry: RendererRegistry?

    public init(types: [CatalogType] = [], registry: RendererRegistry? = nil) {
        self.types = types
        self.registry = registry
    }

    public func type(of entity: Entity) -> CatalogType? {
        if entity.mediaType == "application/ld+json", let subtype = entity.subtype {
            return types.first { $0.type == subtype }
        }
        return types.first { $0.type == entity.mediaType }
            ?? types.first { $0.type == Self.family(entity.mediaType) }
    }

    public func label(of entity: Entity) -> String {
        type(of: entity)?.label ?? entity.subtype ?? entity.mediaType
    }

    /// "Guy Gavriel Kay · 1990": the type's card fields from the thing's data, as `describe` in spec/catalog/index.js writes them, with a duration in words.
    public func subtitle(of entity: Entity) -> String? {
        guard let data = entity.jsonLD, let fields = type(of: entity)?.card else { return nil }
        let parts = fields.compactMap { Self.text(data[$0]) }.map { part in
            if let duration = Self.duration(part) { return duration }
            return part.range(of: #"^\d{4}-\d{2}-\d{2}"#, options: .regularExpression) == nil ? part : String(part.prefix(4))
        }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    public func drawing(of entity: Entity) -> Drawing {
        if entity.mediaType.hasPrefix("image/") || entity.mediaType == "text/uri-list" { return .facts }
        if entity.mediaType == "text/plain" { return .text }
        guard let registry, let script = script(for: entity, in: registry), let origin = URL(string: registry.origin) else { return .facts }
        switch script {
        case "card.js", "page.js": return .facts
        // The other entries that name map.js (GeoJSON, routes) are shapes, not one place.
        case "map.js" where entity.mediaType == "application/ld+json" && entity.coordinate != nil: return .map
        default: return .web(origin: origin)
        }
    }

    private func script(for entity: Entity, in registry: RendererRegistry) -> String? {
        var keys: [String] = []
        if let subtype = entity.subtype {
            let chain = type(of: entity)?.chain ?? []
            keys += (chain.isEmpty ? [subtype] : chain).map { "\(entity.mediaType);\($0)" }
        }
        keys += [entity.mediaType, Self.family(entity.mediaType), "*/*"]
        let entry = keys.lazy.compactMap { registry.renderers[$0] }.first
        return entry?.script?.split(separator: "/").last.map(String.init)
    }

    private static func family(_ mediaType: String) -> String {
        (mediaType.split(separator: "/").first.map(String.init) ?? mediaType) + "/*"
    }

    /// "PT1H30M" as "1 hr 30 min"; nil for anything else.
    static func duration(_ text: String) -> String? {
        guard let match = text.wholeMatch(of: /PT(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?/) else { return nil }
        let parts = [match.1.map { "\($0) hr" }, match.2.map { "\($0) min" }].compactMap { $0 }
        return parts.isEmpty ? nil : parts.joined(separator: " ")
    }

    /// One JSON-LD value as text, the port of `asText` in spec/catalog/index.js.
    static func text(_ value: Any?) -> String? {
        switch value {
        case let list as [Any]:
            let parts = list.compactMap(text).prefix(3)
            return parts.isEmpty ? nil : parts.joined(separator: ", ")
        case let object as [String: Any]:
            return text(object["name"] ?? object["price"] ?? object["@id"])
        case let string as String: return string.isEmpty ? nil : string
        case let number as NSNumber: return number.stringValue
        default: return nil
        }
    }
}

extension Entity {
    /// The thing's record, when its bytes are JSON; the first one of a list.
    public var jsonLD: [String: Any]? {
        guard mediaType.contains("json"), let body,
              let value = try? JSONSerialization.jsonObject(with: Data(body.utf8)) else { return nil }
        return value as? [String: Any] ?? (value as? [[String: Any]])?.first
    }

    public var summary: String? {
        (jsonLD?["description"] as? String).flatMap { $0.isEmpty ? nil : $0 }
    }

    /// Where a place is, from its `geo`.
    public var coordinate: (latitude: Double, longitude: Double)? {
        guard let geo = jsonLD?["geo"] as? [String: Any],
              let latitude = Self.number(geo["latitude"]), let longitude = Self.number(geo["longitude"]),
              abs(latitude) <= 90, abs(longitude) <= 180 else { return nil }
        return (latitude, longitude)
    }

    private static func number(_ value: Any?) -> Double? {
        (value as? NSNumber)?.doubleValue ?? (value as? String).flatMap(Double.init)
    }
}
