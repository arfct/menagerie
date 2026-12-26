import Foundation

/// The person's collections on the phone, so every screen draws with no
/// connection (plans/76, Data). One JSON file per collection under one
/// directory, rewritten whole: the API hands collections over whole, and
/// nothing here is edited offline.
public actor Library {
    /// The plan's limit on how many of a collection's things a client loads.
    static let itemLimit = 1000
    /// The longest text kept with a collection, in bytes.
    static let textLimit = 64 * 1024

    /// Raise it when what is kept of a collection changes: a copy in an older
    /// form still draws, and the next sync reads all of it again.
    static let format = 1

    struct Index: Codable {
        var format: Int? = Library.format
        var cursor: String?
        var order: [CollectionSummary] = []
    }

    private let directory: URL
    private var index: Index
    private var details: [String: CollectionDetail] = [:]

    public init(directory: URL) {
        self.directory = directory
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        index = Self.read(Index.self, at: directory.appendingPathComponent("index.json")) ?? Index()
        if index.format != Self.format { index.cursor = nil }
    }

    public static func standard() -> Library {
        Library(directory: URL.applicationSupportDirectory.appendingPathComponent("Library", isDirectory: true))
    }

    // MARK: - Read

    public var collections: [CollectionSummary] { index.order }

    public func collection(_ id: String) -> CollectionDetail? {
        if let held = details[id] { return held }
        let read = Self.read(CollectionDetail.self, at: file(id))
        details[id] = read
        return read
    }

    public func catalog() -> TypeCatalog? {
        Self.read(TypeCatalog.self, at: directory.appendingPathComponent("catalog.json"))
    }

    /// Titles, notes, tags and descriptions that hold every word, for a search with no connection.
    public func search(_ query: String) -> SearchResults {
        let words = query.split(whereSeparator: \.isWhitespace).map(String.init)
        guard !words.isEmpty else { return SearchResults() }
        func matches(_ fields: [String?]) -> Bool {
            let text = fields.compactMap { $0 }.joined(separator: "\n")
            return words.allSatisfy { text.localizedStandardContains($0) }
        }
        var hits: [SearchResults.Hit] = []
        for summary in index.order {
            for item in collection(summary.id)?.items ?? []
            where matches([item.entity.title, item.note, item.entity.summary] + (item.tags ?? [])) {
                hits.append(.init(entity: item.entity, note: item.note, collectionId: summary.id))
            }
        }
        return SearchResults(collections: index.order.filter { matches([$0.title, $0.description]) }, hits: hits)
    }

    // MARK: - Write

    public func store(_ detail: CollectionDetail) throws {
        try write(detail, to: file(detail.id))
        details[detail.id] = detail
    }

    public func update(_ item: Item, in id: String) throws {
        guard var detail = collection(id), let at = detail.items.firstIndex(where: { $0.id == item.id }) else { return }
        detail.items[at] = item
        try store(detail)
    }

    public func store(_ catalog: TypeCatalog) throws {
        try write(catalog, to: directory.appendingPathComponent("catalog.json"))
    }

    /// Another account's things must not be here after a sign-out.
    public func clear() {
        index = Index()
        details = [:]
        try? FileManager.default.removeItem(at: directory)
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }

    // MARK: - Sync

    /// Brings the copy up to date: asks what changed since the last cursor,
    /// reads those collections again and any it lacks, and drops the ones
    /// the person can no longer open. The cursor is kept only once all of
    /// that is stored, so a sync cut short is done again.
    public func sync(with api: MenagerieAPI) async throws {
        // Saved is made the first time it is read, and `changes` names only what exists.
        let everything = index.cursor == nil
        if everything { _ = try await api.savedCollection() }
        var cursor = index.cursor
        var changed = Set<String>()
        var held: [String] = []
        while true {
            let page = try await api.changes(since: cursor)
            changed.formUnion(page.changed)
            cursor = page.cursor
            if !page.more {
                held = page.collections ?? []
                break
            }
        }
        let summaries = try await api.summaries()
        try Task.checkCancellation()
        // The lists name most of them; a followed or grouped one they leave out is read, and its row made from that.
        var rows = summaries.filter { held.contains($0.id) }
        // Rows first, so the list draws while the collections load.
        let previous = index.order
        index.order = rows + previous.filter { old in held.contains(old.id) && !rows.contains { $0.id == old.id } }
        for id in held {
            do {
                // A heart puts its thing in Saved and `changes` doesn't name Saved for it, so the count is compared too.
                let count = summaries.first { $0.id == id }?.itemCount
                let old = everything || changed.contains(id) ? nil : collection(id).flatMap { count == nil || $0.itemCount == count ? $0 : nil }
                var detail: CollectionDetail
                if let old { detail = old } else { detail = try await api.wholeCollection(id, limit: Self.itemLimit) }
                // Also for one that hasn't changed: a text that couldn't be read last time is asked for again.
                try await fillText(of: &detail, from: api)
                if detail != old { try store(detail) }
            } catch APIError.http(status: 404, _) {
                // Closed to the person since the page was made; the next sync leaves it out.
                continue
            }
        }
        for id in held where !rows.contains(where: { $0.id == id }) {
            if let detail = collection(id) { rows.append(CollectionSummary(detail)) }
        }
        index = Index(cursor: cursor, order: rows)
        try write(index, to: directory.appendingPathComponent("index.json"))
        for old in try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)
        where old.lastPathComponent.hasPrefix("c-") {
            let id = String(old.deletingPathExtension().lastPathComponent.dropFirst(2))
            if !held.contains(id) {
                try? FileManager.default.removeItem(at: old)
                details[id] = nil
            }
        }
    }

    /// The API sends JSON bodies with a collection and leaves text out. A
    /// note has to read with no connection, so its text is fetched here,
    /// once for each version of it.
    private func fillText(of detail: inout CollectionDetail, from api: MenagerieAPI) async throws {
        var held: [String: String] = [:]
        for entity in collection(detail.id)?.items.map(\.entity) ?? [] {
            if let hash = entity.contentHash, let body = entity.body { held[hash] = body }
        }
        for at in detail.items.indices {
            let entity = detail.items[at].entity
            guard entity.body == nil, entity.mediaType.hasPrefix("text/"), let size = entity.size, size <= Self.textLimit else { continue }
            if let body = entity.contentHash.flatMap({ held[$0] }) {
                detail.items[at].entity.body = body
            } else {
                do {
                    detail.items[at].entity.body = try await api.text(of: entity.id)
                } catch APIError.http, APIError.decoding {
                    // This one can't be read now; the next sync asks again.
                    continue
                }
            }
        }
    }

    // MARK: - Files

    private func file(_ id: String) -> URL {
        // Ids are the server's; keep one from naming a path.
        let safe = id.filter { $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" }
        return directory.appendingPathComponent("c-\(safe).json")
    }

    private func write(_ value: some Encodable, to url: URL) throws {
        var options: Data.WritingOptions = [.atomic]
        #if os(iOS)
        options.insert(.completeFileProtectionUntilFirstUserAuthentication)
        #endif
        try JSONEncoder().encode(value).write(to: url, options: options)
    }

    private static func read<T: Decodable>(_ type: T.Type, at url: URL) -> T? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }
}

extension CollectionSummary {
    init(_ detail: CollectionDetail) {
        self.init(id: detail.id, owner: detail.owner, kind: detail.kind, title: detail.title, url: detail.url,
                  description: detail.description,
                  previews: detail.items.filter { $0.picture != nil }.prefix(4).map {
                      Preview(entityId: $0.entity.id, previewUrl: $0.picture?.absoluteString, title: $0.entity.title)
                  },
                  itemCount: detail.itemCount, role: detail.role, visibility: nil,
                  defaultView: detail.defaultView, updatedAt: "")
    }
}
