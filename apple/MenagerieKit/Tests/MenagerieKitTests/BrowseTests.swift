import XCTest
@testable import MenagerieKit

final class BrowseTests: XCTestCase {
    private var directory: URL!

    override func setUp() {
        directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    }

    override func tearDown() {
        try? FileManager.default.removeItem(at: directory)
    }

    // MARK: - A small server

    private static let person = #"{"id":"P","handle":"ada","display_name":"Ada"}"#

    private static func row(_ id: String, items: Int = 0) -> String {
        #"{"id":"\#(id)","owner":\#(person),"kind":"list","title":"List \#(id)","url":"https://menagerie.fyi/c/\#(id)","previews":[],"item_count":\#(items),"role":"admin","updated_at":"2026-12-25T00:00:00Z"}"#
    }

    private static func detail(_ id: String, items: [String], next: String? = nil, count: Int? = nil) -> String {
        let list = items.map { #"{"id":"I-\#($0)","entity":{"id":"E-\#($0)","media_type":"text/plain","title":"\#($0)","body":"x"},"note":"note on \#($0)"}"# }
        return #"{"id":"\#(id)","owner":\#(person),"kind":"list","title":"List \#(id)","url":"https://menagerie.fyi/c/\#(id)","item_count":\#(count ?? items.count),"role":"admin","items":[\#(list.joined(separator: ","))],"next":\#(next.map { "\"\($0)\"" } ?? "null")}"#
    }

    /// Answers by path and query; a missing route is a 404.
    private final class Server: @unchecked Sendable {
        private let lock = NSLock()
        private var routes: [String: String] = [:]
        private var log: [String] = []

        subscript(route: String) -> String? {
            get { lock.withLock { routes[route] } }
            set { lock.withLock { routes[route] = newValue } }
        }
        func takeLog() -> [String] { lock.withLock { defer { log = [] }; return log } }

        var api: MenagerieAPI {
            MenagerieAPI(tokens: FixedTokens(), transport: HTTPTransport { [self] request in
                let url = request.url!
                let route = url.path.replacingOccurrences(of: "/api/", with: "") + (url.query.map { "?" + $0 } ?? "")
                let body = lock.withLock { log.append(route); return routes[route] }
                let response = HTTPURLResponse(url: url, statusCode: body == nil ? 404 : 200, httpVersion: nil, headerFields: nil)!
                return (Data((body ?? "{}").utf8), response)
            })
        }
    }

    private func server() -> Server {
        let server = Server()
        server["me/saved"] = Self.detail("S", items: [])
        server["me/saved?limit=0"] = Self.row("S")
        server["collections"] = #"{"items":[\#(Self.row("A", items: 2))],"next":null}"#
        server["collections?shared=true"] = #"{"items":[],"next":null}"#
        server["collections?followed=true"] = #"{"items":[\#(Self.row("A"))],"next":null}"#
        server["me/changes"] = #"{"changed":[],"collections":["S","A"],"cursor":"5","more":false}"#
        server["collections/S"] = Self.detail("S", items: [])
        server["collections/A"] = Self.detail("A", items: ["one"], next: "n", count: 2)
        server["collections/A?cursor=n"] = Self.detail("A", items: ["two"], count: 2)
        return server
    }

    // MARK: - Sync

    func testFirstSyncReadsEverythingAndOpensOffline() async throws {
        try await Library(directory: directory).sync(with: server().api)
        let reopened = Library(directory: directory)
        let ids = await reopened.collections.map(\.id)
        XCTAssertEqual(ids, ["S", "A"])
        let items = await reopened.collection("A")?.items.map(\.id)
        XCTAssertEqual(items, ["I-one", "I-two"])
    }

    func testLaterSyncReadsOnlyWhatChanged() async throws {
        let server = server()
        let library = Library(directory: directory)
        try await library.sync(with: server.api)
        _ = server.takeLog()
        server["me/changes?cursor=5"] = #"{"changed":["A"],"collections":null,"cursor":"6","more":true}"#
        server["me/changes?cursor=6"] = #"{"changed":[],"collections":["S","A"],"cursor":"7","more":false}"#
        server["collections/A"] = Self.detail("A", items: ["three"])
        try await library.sync(with: server.api)
        let log = server.takeLog()
        XCTAssertTrue(log.contains("collections/A"))
        XCTAssertFalse(log.contains("collections/S"))
        let items = await library.collection("A")?.items.map(\.id)
        XCTAssertEqual(items, ["I-three"])
    }

    func testACollectionNoLongerOpenIsDropped() async throws {
        let server = server()
        let library = Library(directory: directory)
        try await library.sync(with: server.api)
        server["me/changes?cursor=5"] = #"{"changed":[],"collections":["S"],"cursor":"5","more":false}"#
        try await library.sync(with: server.api)
        let reopened = Library(directory: directory)
        let gone = await reopened.collection("A")
        XCTAssertNil(gone)
        let ids = await reopened.collections.map(\.id)
        XCTAssertEqual(ids, ["S"])
    }

    func testAFailedSyncKeepsTheOldCursor() async throws {
        let server = server()
        let library = Library(directory: directory)
        try await library.sync(with: server.api)
        server["me/changes?cursor=5"] = #"{"changed":["A"],"collections":["S","A"],"cursor":"6","more":false}"#
        server["collections/A"] = "not json"
        do { try await library.sync(with: server.api); XCTFail("expected an error") } catch {}
        _ = server.takeLog()
        server["collections/A"] = Self.detail("A", items: ["three"])
        try await library.sync(with: server.api)
        XCTAssertTrue(server.takeLog().contains("me/changes?cursor=5"))
        let items = await library.collection("A")?.items.map(\.id)
        XCTAssertEqual(items, ["I-three"])
    }

    func testTextIsFetchedOnceForEachVersion() async throws {
        let server = server()
        let note = { (hash: String) in
            #"{"id":"A","owner":\#(Self.person),"kind":"list","title":"A","url":"https://menagerie.fyi/c/A","item_count":1,"role":"admin","items":[{"id":"I","entity":{"id":"E","media_type":"text/plain","content_hash":"\#(hash)","size":5,"body":null}}],"next":null}"#
        }
        server["collections/A"] = note("h1")
        let library = Library(directory: directory)
        try await library.sync(with: server.api)
        let missing = await library.collection("A")?.items.first?.entity.body
        XCTAssertNil(missing)

        // Unchanged, but its text was not to be had last time.
        server["entities/E/bytes"] = "first"
        server["me/changes?cursor=5"] = #"{"changed":[],"collections":["S","A"],"cursor":"5","more":false}"#
        try await library.sync(with: server.api)
        let first = await library.collection("A")?.items.first?.entity.body
        XCTAssertEqual(first, "first")

        server["me/changes?cursor=5"] = #"{"changed":["A"],"collections":["S","A"],"cursor":"5","more":false}"#
        _ = server.takeLog()
        try await library.sync(with: server.api)
        XCTAssertFalse(server.takeLog().contains("entities/E/bytes"))

        server["collections/A"] = note("h2")
        server["entities/E/bytes"] = "second"
        try await library.sync(with: server.api)
        let second = await library.collection("A")?.items.first?.entity.body
        XCTAssertEqual(second, "second")
    }

    func testACountThatMovedIsReadAgainThoughChangesDoesNotNameIt() async throws {
        let server = server()
        let library = Library(directory: directory)
        try await library.sync(with: server.api)
        server["me/changes?cursor=5"] = #"{"changed":[],"collections":["S","A"],"cursor":"5","more":false}"#
        server["me/saved?limit=0"] = Self.row("S", items: 1)
        server["collections/S"] = Self.detail("S", items: ["hearted"])
        _ = server.takeLog()
        try await library.sync(with: server.api)
        let items = await library.collection("S")?.items.map(\.id)
        XCTAssertEqual(items, ["I-hearted"])
        XCTAssertFalse(server.takeLog().contains("collections/A"))
    }

    func testACopyInAnOlderFormDrawsAndIsReadAgain() async throws {
        let server = server()
        try await Library(directory: directory).sync(with: server.api)
        let file = directory.appendingPathComponent("index.json")
        var index = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? [String: Any])
        index["format"] = nil
        try JSONSerialization.data(withJSONObject: index).write(to: file)

        let library = Library(directory: directory)
        let ids = await library.collections.map(\.id)
        XCTAssertEqual(ids, ["S", "A"])
        _ = server.takeLog()
        try await library.sync(with: server.api)
        XCTAssertTrue(server.takeLog().contains("collections/A"))
    }

    func testClearLeavesNothing() async throws {
        let library = Library(directory: directory)
        try await library.sync(with: server().api)
        await library.clear()
        let reopened = Library(directory: directory)
        let ids = await reopened.collections
        let detail = await reopened.collection("A")
        XCTAssertTrue(ids.isEmpty)
        XCTAssertNil(detail)
    }

    func testOfflineSearchNeedsEveryWord() async throws {
        let library = Library(directory: directory)
        try await library.sync(with: server().api)
        let both = await library.search("NOTE two")
        XCTAssertEqual(both.hits.map(\.entity.id), ["E-two"])
        let none = await library.search("one two")
        XCTAssertTrue(none.isEmpty)
    }

    // MARK: - Calls

    func testCommentSendsItsKeyAndHeartUsesItsMethod() async throws {
        let recorder = RecordingTransport([
            (("POST", "/api/comments"), 201, Data(#"{"id":"C","author":null,"body":"Hi","created_at":"2026-12-25T00:00:00Z"}"#.utf8)),
            (("DELETE", "/api/hearts"), 200, Data(#"{"counts":{},"total":0,"mine":null}"#.utf8)),
        ])
        let api = MenagerieAPI(tokens: FixedTokens(), transport: recorder.transport)
        _ = try await api.comment("Hi", on: "I", key: "k1")
        XCTAssertEqual(recorder.requests[0].value(forHTTPHeaderField: "Idempotency-Key"), "k1")
        XCTAssertEqual(recorder.body(of: 0)["target_kind"] as? String, "item")
        XCTAssertEqual(recorder.body(of: 0)["target_id"] as? String, "I")
        _ = try await api.setHeart(false, item: "I", in: "A")
        XCTAssertEqual((recorder.body(of: 1)["target"] as? [String: Any])?["item"] as? String, "I")
    }

    func testAnItemIsSharedInItsCollectionElseAtItsOwnAddress() async throws {
        let server = server()
        server["entities/E/share-links"] = #"{"standalone":null,"collections":[{"id":"A","title":"Recipes","url":"https://menagerie.fyi/@ada/recipes/e/pie-e?key=k"}]}"#
        server["entities/F/share-links"] = #"{"standalone":"https://menagerie.fyi/e/rope-f","collections":[]}"#
        let recipe = try await server.api.shareLinks(of: "E")
        XCTAssertEqual(recipe.url(in: "A")?.absoluteString, "https://menagerie.fyi/@ada/recipes/e/pie-e?key=k")
        // Another collection of theirs that opens for no one else has no address to send.
        XCTAssertNil(recipe.url(in: "B"))
        let film = try await server.api.shareLinks(of: "F")
        XCTAssertEqual(film.url(in: "B")?.absoluteString, "https://menagerie.fyi/e/rope-f")
    }

    // MARK: - Types

    private let catalog = TypeCatalog(
        types: [
            CatalogType(type: "Place", label: "Place", icon: "place", card: ["address"], chain: ["Place", "Thing"]),
            CatalogType(type: "Book", label: "Book", icon: "text", card: ["author", "datePublished"], chain: ["Book", "CreativeWork", "Thing"]),
        ],
        registry: RendererRegistry(origin: "https://render.example", renderers: [
            "application/ld+json;Place": .init(script: "https://render.example/r/map.js"),
            "application/ld+json;Recipe": .init(script: "https://render.example/r/recipe.js"),
            "application/ld+json": .init(script: "https://render.example/r/card.js"),
            "*/*": .init(script: "https://render.example/r/text.js"),
        ])
    )

    private func thing(_ subtype: String, _ body: String) -> Entity {
        Entity(id: "E", mediaType: "application/ld+json", subtype: subtype, title: nil, previewUrl: nil, body: body)
    }

    func testSubtitleReadsTheCardFieldsAsTheWebDoes() {
        let book = thing("Book", #"{"author":[{"name":"Guy Gavriel Kay"}],"datePublished":"1990-05-01"}"#)
        XCTAssertEqual(catalog.subtitle(of: book), "Guy Gavriel Kay · 1990")
    }

    func testDurationsReadInWords() {
        XCTAssertEqual(TypeCatalog.duration("PT1H30M"), "1 hr 30 min")
        XCTAssertEqual(TypeCatalog.duration("PT30M"), "30 min")
        XCTAssertNil(TypeCatalog.duration("PT"))
        XCTAssertNil(TypeCatalog.duration("Portland"))
    }

    func testDrawingFollowsTheRegistry() {
        XCTAssertEqual(catalog.drawing(of: thing("Place", #"{"geo":{"latitude":"40.7","longitude":-73.9}}"#)), .map)
        XCTAssertEqual(catalog.drawing(of: thing("Book", "{}")), .facts)
        XCTAssertEqual(catalog.drawing(of: thing("Recipe", "{}")), .web(origin: URL(string: "https://render.example")!))
        XCTAssertEqual(catalog.drawing(of: Entity(id: "E", mediaType: "text/plain", subtype: nil, title: nil, previewUrl: nil, body: "hi")), .text)
    }
}
