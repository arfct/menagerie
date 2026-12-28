import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// The calls the clients make, with a bearer token and one retry after a 401.
public struct MenagerieAPI: Sendable {
    public let origin: URL
    private let tokens: any TokenProvider
    private let transport: HTTPTransport

    public init(origin: URL = Menagerie.origin, tokens: any TokenProvider, transport: HTTPTransport = .urlSession) {
        self.origin = origin
        self.tokens = tokens
        self.transport = transport
    }

    public func resolve(_ hint: ResolveHint, type: String = "application/ld+json") async throws -> [Candidate] {
        let response: ResolveResponse = try await send("POST", "api/entities/resolve", body: ResolveRequest(type: type, hint: hint))
        return response.candidates
    }

    /// The implicit Saved collection, without its items.
    public func savedCollection() async throws -> Collection {
        try await send("GET", "api/me/saved", query: [URLQueryItem(name: "limit", value: "0")])
    }

    /// The viewer's own collections, first page.
    public func collections() async throws -> [Collection] {
        let page: CollectionPage = try await send("GET", "api/collections")
        return page.items
    }

    public func addItems(to collectionId: String, _ items: [ItemInput]) async throws -> AddItemsResult {
        try await send("POST", "api/collections/\(collectionId)/items", body: AddItemsRequest(items: items))
    }

    public func me() async throws -> Person {
        try await send("GET", "api/me")
    }

    /// An entity's record, its anchors included.
    public func entity(_ id: String) async throws -> Entity {
        try await send("GET", "api/entities/\(id)")
    }

    /// The thing's links (plans/55). Links read for the first time come back
    /// with `syncing` true; read again a few seconds later.
    public func anchors(of id: String) async throws -> AnchorsRead {
        try await send("GET", "api/entities/\(id)/anchors")
    }

    /// Where the thing can be sent (plans/69).
    public func shareLinks(of id: String) async throws -> ShareLinks {
        try await send("GET", "api/entities/\(id)/share-links")
    }

    public func createEntity(_ input: EntityInput) async throws -> Entity {
        try await send("POST", "api/entities", body: input)
    }

    // MARK: - Browsing (plans/76)

    public func changes(since cursor: String?) async throws -> ChangesPage {
        try await send("GET", "api/me/changes", query: cursor.map { [URLQueryItem(name: "cursor", value: $0)] } ?? [])
    }

    /// Every row the lists have: Saved, the viewer's own, those shared with them, and those they follow.
    public func summaries() async throws -> [CollectionSummary] {
        let saved: CollectionSummary = try await send("GET", "api/me/saved", query: [URLQueryItem(name: "limit", value: "0")])
        var rows = [saved]
        for filter in [nil, "shared", "followed"] {
            var next: String?
            repeat {
                var query = filter.map { [URLQueryItem(name: $0, value: "true")] } ?? []
                if let next { query.append(URLQueryItem(name: "cursor", value: next)) }
                let page: SummaryPage = try await send("GET", "api/collections", query: query)
                rows += page.items.filter { row in !rows.contains { $0.id == row.id } }
                next = page.next
            } while next != nil
        }
        return rows
    }

    /// The collection with every page of its items, up to `limit`; `next` stays set when there are more.
    public func wholeCollection(_ id: String, limit: Int) async throws -> CollectionDetail {
        var whole: CollectionDetail = try await send("GET", "api/collections/\(id)")
        while let next = whole.next, whole.items.count < limit {
            let page: CollectionDetail = try await send("GET", "api/collections/\(id)", query: [URLQueryItem(name: "cursor", value: next)])
            whole.items += page.items
            whole.next = page.next
        }
        return whole
    }

    public func search(_ query: String) async throws -> SearchResults {
        try await send("GET", "api/search", query: [URLQueryItem(name: "q", value: String(query.prefix(200)))])
    }

    public func comments(on item: String, in collection: String) async throws -> [Comment] {
        let threads: CommentThreads = try await send("GET", "api/collections/\(collection)/comments",
                                                     query: [URLQueryItem(name: "item_id", value: item)])
        return threads.items[item] ?? []
    }

    /// `key` is one per comment written, so sending it again after a lost answer cannot post it twice.
    public func comment(_ body: String, on item: String, key: String) async throws -> Comment {
        try await send("POST", "api/comments", body: CommentRequest(targetKind: "item", targetId: item, body: body),
                       headers: ["Idempotency-Key": key])
    }

    public func setHeart(_ on: Bool, item: String, in collection: String) async throws -> Reactions {
        try await send(on ? "PUT" : "DELETE", "api/hearts", body: HeartRequest(collection: collection, target: .init(item: item)))
    }

    public func catalog() async throws -> TypeCatalog {
        let types: TypesResponse = try await send("GET", "api/types")
        return TypeCatalog(types: types.types, registry: try await send("GET", "api/renderers"))
    }

    /// The thing's bytes as text, for a type whose record comes without its body.
    public func text(of id: String) async throws -> String {
        let data = try await data("GET", "api/entities/\(id)/bytes")
        guard let text = String(data: data, encoding: .utf8) else { throw APIError.decoding("not text") }
        return text
    }

    private func send<T: Decodable>(_ method: String, _ path: String, query: [URLQueryItem] = [],
                                    body: (any Encodable)? = nil, headers: [String: String] = [:]) async throws -> T {
        let data = try await data(method, path, query: query, body: body, headers: headers)
        do {
            return try JSONCoding.decoder.decode(T.self, from: data)
        } catch {
            throw APIError.decoding(String(describing: error))
        }
    }

    private func data(_ method: String, _ path: String, query: [URLQueryItem] = [],
                      body: (any Encodable)? = nil, headers: [String: String] = [:]) async throws -> Data {
        var parts = URLComponents(url: origin.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        if !query.isEmpty { parts.queryItems = query }
        var request = URLRequest(url: parts.url!)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONCoding.encoder.encode(body)
        }

        var (data, response) = try await perform(request, token: try await tokens.accessToken())
        if response.statusCode == 401 {
            (data, response) = try await perform(request, token: try await tokens.refreshAccessToken())
            if response.statusCode == 401 { throw APIError.unauthorized }
        }
        guard (200..<300).contains(response.statusCode) else {
            let body = try? JSONCoding.decoder.decode(APIErrorBody.self, from: data)
            throw APIError.http(status: response.statusCode, message: body?.message ?? body?.error)
        }
        return data
    }

    private func perform(_ request: URLRequest, token: String) async throws -> (Data, HTTPURLResponse) {
        var request = request
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        return try await transport.send(request)
    }
}
