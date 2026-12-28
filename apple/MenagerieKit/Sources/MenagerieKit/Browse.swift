import Foundation

// What the native screens read (plans/76): collections with their items,
// comments, reactions, search, and what changed since a cursor.

/// The reactions on one target (plans/61). `mine` is the viewer's emoji, ♥ for the heart.
public struct Reactions: Codable, Sendable, Equatable {
    public static let heart = "♥"

    public var counts: [String: Int]
    public var total: Int
    public var mine: String?

    public init(counts: [String: Int] = [:], total: Int = 0, mine: String? = nil) {
        self.counts = counts
        self.total = total
        self.mine = mine
    }
}

/// A collection's row in a list: enough to draw it with no other call.
public struct CollectionSummary: Codable, Sendable, Equatable, Identifiable {
    public struct Preview: Codable, Sendable, Equatable {
        public var entityId: String
        public var previewUrl: String?
        public var title: String?
    }

    public var id: String
    public var owner: Person
    public var kind: String
    public var title: String
    public var url: String
    public var description: String?
    public var previews: [Preview]
    public var itemCount: Int
    public var role: Role
    public var visibility: String?
    public var defaultView: String?
    public var updatedAt: String

    public var pictures: [URL] { previews.compactMap { $0.previewUrl.flatMap(URL.init(string:)) } }
}

public struct CollectionSection: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    /// Markdown.
    public var header: String?
}

/// A collection with its items: one page from the API, all of them in the library.
public struct CollectionDetail: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var owner: Person
    public var kind: String
    public var title: String
    public var url: String
    public var description: String?
    public var itemCount: Int
    public var role: Role
    public var defaultView: String?
    public var sections: [CollectionSection]?
    public var items: [Item]
    public var next: String?

    public var canComment: Bool { role != .view }

    /// The items under their sections, in order; an item whose section is gone is in the first, as the server counts it.
    public var grouped: [(section: CollectionSection?, items: [Item])] {
        guard let sections, sections.count > 1 else { return [(sections?.first, items)] }
        let known = Set(sections.map(\.id))
        return sections.enumerated().map { index, section in
            (section, items.filter { item in
                guard let id = item.section, known.contains(id) else { return index == 0 }
                return id == section.id
            })
        }
    }
}

/// The addresses a thing can be sent at (plans/69): its own when anyone may open it there, and its address in
/// each collection that would open for the person it is sent to, with the key where access is by link.
public struct ShareLinks: Codable, Sendable, Equatable {
    public struct Place: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var title: String
        public var url: String
    }

    public var standalone: String?
    public var collections: [Place]

    /// The address to send from `collection`: the thing inside it, else the thing's own. Nil when neither opens for anyone else.
    public func url(in collection: String) -> URL? {
        (collections.first { $0.id == collection }?.url ?? standalone).flatMap(URL.init(string:))
    }
}

struct SummaryPage: Decodable {
    var items: [CollectionSummary]
    var next: String?
}

public struct Comment: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    /// Nil when the comment was deleted and only holds its thread open.
    public var author: Person?
    public var via: String?
    public var body: String
    public var parentId: String?
    public var deleted: Bool?
    public var createdAt: String
}

struct CommentThreads: Decodable {
    var collection: [Comment]
    var items: [String: [Comment]]
}

struct CommentRequest: Encodable {
    var targetKind: String
    var targetId: String
    var body: String
}

struct HeartRequest: Encodable {
    struct Target: Encodable { var item: String }
    var collection: String
    var target: Target
}

/// listChanges: see its description in spec/openapi.yaml.
public struct ChangesPage: Codable, Sendable, Equatable {
    public var changed: [String]
    /// On the last page, every collection a copy should hold.
    public var collections: [String]?
    public var cursor: String
    public var more: Bool
}

public struct SearchResults: Decodable, Sendable, Equatable {
    public struct Hit: Decodable, Sendable, Equatable, Identifiable {
        public var entity: Entity
        public var note: String?
        public var collectionId: String
        public var id: String { collectionId + "/" + entity.id }

        public init(entity: Entity, note: String?, collectionId: String) {
            self.entity = entity
            self.note = note
            self.collectionId = collectionId
        }
    }
    struct Collections: Decodable, Equatable { var items: [CollectionSummary] }
    struct Section: Decodable, Equatable { var items: [Hit] }

    public var collections: [CollectionSummary]
    public var hits: [Hit]

    private enum Keys: String, CodingKey { case collections, sections }

    public init(collections: [CollectionSummary] = [], hits: [Hit] = []) {
        self.collections = collections
        self.hits = hits
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: Keys.self)
        collections = try container.decodeIfPresent(Collections.self, forKey: .collections)?.items ?? []
        hits = try container.decode([Section].self, forKey: .sections).flatMap(\.items)
    }

    public var isEmpty: Bool { collections.isEmpty && hits.isEmpty }
}
