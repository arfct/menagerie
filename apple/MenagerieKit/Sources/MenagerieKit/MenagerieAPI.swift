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

    public func createEntity(_ input: EntityInput) async throws -> Entity {
        try await send("POST", "api/entities", body: input)
    }

    private func send<T: Decodable>(_ method: String, _ path: String, query: [URLQueryItem] = [],
                                    body: (any Encodable)? = nil) async throws -> T {
        var parts = URLComponents(url: origin.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        if !query.isEmpty { parts.queryItems = query }
        var request = URLRequest(url: parts.url!)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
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
        do {
            return try JSONCoding.decoder.decode(T.self, from: data)
        } catch {
            throw APIError.decoding(String(describing: error))
        }
    }

    private func perform(_ request: URLRequest, token: String) async throws -> (Data, HTTPURLResponse) {
        var request = request
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        return try await transport.send(request)
    }
}
