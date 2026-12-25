import Foundation

// The API's JSON, limited to the fields the clients read. The wire format is
// snake_case; `JSONCoding` converts, so these stay camelCase.

public struct Person: Codable, Sendable, Equatable {
    public var id: String
    public var handle: String
    public var displayName: String
    public var avatar: String?
}

public struct Entity: Codable, Sendable, Equatable {
    public var id: String
    public var mediaType: String
    public var subtype: String?
    public var title: String?
    public var previewUrl: String?
    /// The preview's size in pixels, when known.
    public var previewWidth: Int?
    public var previewHeight: Int?
    public var contentHash: String?
    /// In bytes.
    public var size: Int?
    /// The bytes as text when small and JSON; the gathered view reads the thing's own facts from it.
    public var body: String?
    /// On getEntity only: the links that define the thing, primary first (plans/50).
    public var anchors: [Anchor]?

    public init(id: String, mediaType: String, subtype: String? = nil, title: String? = nil,
                previewUrl: String? = nil, body: String? = nil, anchors: [Anchor]? = nil) {
        self.id = id
        self.mediaType = mediaType
        self.subtype = subtype
        self.title = title
        self.previewUrl = previewUrl
        self.body = body
        self.anchors = anchors
    }
}

/// A link that defines a thing and supplies its data (plans/50), with what its
/// link preview said when last read. Shown as the source's, linked to `url`.
public struct Anchor: Codable, Sendable, Equatable, Identifiable {
    public var url: String
    /// A link source's kind (google-kg, yelp, tripadvisor, … as the service lists them), or web.
    public var kind: String
    public var domain: String
    public var siteName: String?
    public var title: String?
    public var description: String?
    public var imageUrl: String?
    public var imageWidth: Int?
    public var imageHeight: Int?
    /// When the image is a matrix of other pictures (Google's 2x2 composite).
    public var imageGrid: ImageGrid?
    public var rating: Double?
    public var ratingCount: Int?
    public var readAt: String?
    public var removable: Bool
    /// The site's icon at 64 px (Google's favicon service).
    public var faviconUrl: String?
    /// False for a link no known source recognizes yet (plans/56): shown marked, never read for the thing's facts. Nil from an older answer.
    public var canonical: Bool?
    /// The top of the source's rating scale, when the answer says (`scale` falls back).
    public var ratingScale: Int?
    /// Where the source's description ranks for "About", lowest first; nil when it never describes the thing or the answer doesn't say.
    public var aboutRank: Int?

    public var id: String { url }

    public init(url: String, kind: String, domain: String, siteName: String? = nil, title: String? = nil,
                description: String? = nil, imageUrl: String? = nil, imageWidth: Int? = nil, imageHeight: Int? = nil,
                imageGrid: ImageGrid? = nil, rating: Double? = nil, ratingCount: Int? = nil,
                readAt: String? = nil, removable: Bool = false, faviconUrl: String? = nil,
                canonical: Bool? = nil, ratingScale: Int? = nil, aboutRank: Int? = nil) {
        self.url = url
        self.kind = kind
        self.domain = domain
        self.siteName = siteName
        self.title = title
        self.description = description
        self.imageUrl = imageUrl
        self.imageWidth = imageWidth
        self.imageHeight = imageHeight
        self.imageGrid = imageGrid
        self.rating = rating
        self.ratingCount = ratingCount
        self.readAt = readAt
        self.removable = removable
        self.faviconUrl = faviconUrl
        self.canonical = canonical
        self.ratingScale = ratingScale
        self.aboutRank = aboutRank
    }
}

public struct ImageGrid: Codable, Sendable, Equatable {
    public var rows: Int
    public var cols: Int

    public init(rows: Int, cols: Int) {
        self.rows = rows
        self.cols = cols
    }
}

/// listAnchors: the anchors, and whether some are still being read (plans/55).
public struct AnchorsRead: Codable, Sendable, Equatable {
    public var anchors: [Anchor]
    public var syncing: Bool

    public init(anchors: [Anchor], syncing: Bool) {
        self.anchors = anchors
        self.syncing = syncing
    }
}

/// What createEntity stores: exactly one of `body` or `bytesBase64`.
public struct EntityInput: Codable, Sendable, Equatable {
    public var mediaType: String
    public var subtype: String?
    public var body: String?
    public var bytesBase64: String?
    public var title: String?
    public var aliases: [String]?

    public init(mediaType: String, subtype: String? = nil, body: String? = nil,
                bytesBase64: String? = nil, title: String? = nil, aliases: [String]? = nil) {
        self.mediaType = mediaType
        self.subtype = subtype
        self.body = body
        self.bytesBase64 = bytesBase64
        self.title = title
        self.aliases = aliases
    }
}

public struct Candidate: Codable, Sendable, Equatable {
    public var entityId: String?
    public var mediaType: String
    public var title: String?
    public var subtitle: String?
    public var confidence: Double
    public var entityInput: EntityInput?

    public init(entityId: String? = nil, mediaType: String, title: String? = nil,
                subtitle: String? = nil, confidence: Double, entityInput: EntityInput? = nil) {
        self.entityId = entityId
        self.mediaType = mediaType
        self.title = title
        self.subtitle = subtitle
        self.confidence = confidence
        self.entityInput = entityInput
    }

    /// Nil when the server returned neither an existing entity nor an input
    /// to make one, which the schema allows but the clients cannot save.
    public var itemInput: ItemInput? {
        if let entityId { return .entityId(entityId) }
        if let entityInput { return .entity(entityInput) }
        return nil
    }

    /// The candidate the web Add flow saves without asking: the only one, or a
    /// leader at 0.9 or more with a clear gap to the runner-up.
    public static func clearChoice(among candidates: [Candidate]) -> Candidate? {
        guard let first = candidates.first else { return nil }
        if candidates.count == 1 { return first }
        let second = candidates[1].confidence
        return first.confidence >= 0.9 && second < first.confidence - 0.1 ? first : nil
    }

    /// What a URL becomes when nothing resolves: a bare link, titled by its
    /// host and path, the same as the web Add flow.
    public static func link(_ url: URL) -> Candidate {
        let text = url.absoluteString
        let title = String(text.replacingOccurrences(of: #"^https?://(www\.)?"#, with: "", options: .regularExpression).prefix(80))
        return Candidate(mediaType: "text/uri-list", title: title, subtitle: "Saved as a link", confidence: 1,
                         entityInput: EntityInput(mediaType: "text/uri-list", body: text, title: title, aliases: [text]))
    }
}

/// One of the three forms addItems accepts; the clients use two.
public enum ItemInput: Encodable, Sendable, Equatable {
    case entityId(String)
    case entity(EntityInput)

    private enum Keys: String, CodingKey { case entityId, entity }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: Keys.self)
        switch self {
        case .entityId(let id): try container.encode(id, forKey: .entityId)
        case .entity(let input): try container.encode(input, forKey: .entity)
        }
    }
}

public struct Item: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var entity: Entity
    /// The section it is in; nil is the first (plans/30).
    public var section: String?
    public var note: String?
    public var tags: [String]?
    /// The item's own picture in this collection, over the thing's (plans/38, plans/65).
    public var image: String?
    public var addedBy: Person?
    public var reactions: Reactions?
    public var commentCount: Int?

    public init(id: String, entity: Entity, section: String? = nil, note: String? = nil, tags: [String]? = nil,
                image: String? = nil, addedBy: Person? = nil, reactions: Reactions? = nil, commentCount: Int? = nil) {
        self.id = id
        self.entity = entity
        self.section = section
        self.note = note
        self.tags = tags
        self.image = image
        self.addedBy = addedBy
        self.reactions = reactions
        self.commentCount = commentCount
    }

    public var picture: URL? { (image ?? entity.previewUrl).flatMap(URL.init(string:)) }
}

public struct AddItemsResult: Codable, Sendable, Equatable {
    public var added: [Item]
    /// Entity ids already in the collection.
    public var skipped: [String]
}

public enum Role: String, Codable, Sendable {
    case view, comment, edit, admin

    public var canAdd: Bool { self == .edit || self == .admin }
}

/// A collection without its items: a listCollections row, or getSaved with
/// `limit=0`.
public struct Collection: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var title: String
    public var kind: String
    public var role: Role
    public var itemCount: Int

    public init(id: String, title: String, kind: String, role: Role, itemCount: Int) {
        self.id = id
        self.title = title
        self.kind = kind
        self.role = role
        self.itemCount = itemCount
    }
}

public struct CollectionPage: Codable, Sendable {
    public var items: [Collection]
    public var next: String?
}

public struct ResolveHint: Encodable, Sendable, Equatable {
    public var url: String?
    public var text: String?
    /// Pasted bytes, such as a page's JSON-LD; the server parses it as one object.
    public var body: String?

    public init(url: String? = nil, text: String? = nil, body: String? = nil) {
        self.url = url
        self.text = text
        self.body = body
    }
}

struct ResolveRequest: Encodable {
    var type: String
    var hint: ResolveHint
}

struct ResolveResponse: Decodable {
    var candidates: [Candidate]
}

struct AddItemsRequest: Encodable {
    var items: [ItemInput]
}

struct TokenResponse: Decodable {
    var accessToken: String
    var expiresIn: Double
    var refreshToken: String
}

struct OAuthErrorBody: Decodable {
    var error: String
    var errorDescription: String?
}

struct APIErrorBody: Decodable {
    var error: String
    var message: String?
}

enum JSONCoding {
    static let decoder: JSONDecoder = {
        let d = JSONDecoder()
        d.keyDecodingStrategy = .convertFromSnakeCase
        d.dateDecodingStrategy = .iso8601
        return d
    }()

    static let encoder: JSONEncoder = {
        let e = JSONEncoder()
        e.keyEncodingStrategy = .convertToSnakeCase
        e.dateEncodingStrategy = .iso8601
        return e
    }()
}
