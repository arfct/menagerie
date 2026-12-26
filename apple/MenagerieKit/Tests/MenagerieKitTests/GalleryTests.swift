import XCTest
@testable import MenagerieKit

final class GalleryTests: XCTestCase {
    private static let root = URL(fileURLWithPath: #filePath).pathComponents.dropLast(5).joined(separator: "/")

    private func entity(_ mediaType: String, _ subtype: String? = nil, id: String = "E") throws -> Entity {
        var fields = ["id": id, "mediaType": mediaType]
        fields["subtype"] = subtype
        return try JSONDecoder().decode(Entity.self, from: JSONEncoder().encode(fields))
    }

    // MARK: - The website's table

    private struct Catalog: Decodable {
        struct Entry: Decodable {
            var key: String?
            var parent: String?
            var plural: String?
            var about: String?
        }
        var entries: [String: Entry]
        var parents: [String: String]

        func key(of name: String) -> String? {
            var at: String? = name
            while let type = at {
                if let key = entries[type]?.key { return key == "link" ? "bookmark" : key }
                at = entries[type]?.parent ?? parents[type]
            }
            return nil
        }
    }

    func testTypesAreTheOnesTheFieldDraws() throws {
        let source = try String(contentsOfFile: Self.root + "/worker/app/lib/gallery/types.ts", encoding: .utf8)
        XCTAssertEqual(GalleryType.all.map(\.key), source.matches(of: /\{ key: "(\w+)", label/).map { String($0.1) })
    }

    func testEveryClassAndMediaTypeIsUnderTheWebsitesKey() throws {
        let catalog = try JSONDecoder().decode(Catalog.self, from: Data(contentsOf: URL(fileURLWithPath: Self.root + "/spec/catalog/types.json")))
        let names = Set(catalog.entries.keys).union(catalog.parents.keys)
        for type in GalleryType.all {
            XCTAssertEqual(type.holds, names.filter { catalog.key(of: $0) == type.key }, type.key)
        }
    }

    func testWordsAreTheWebsites() throws {
        let source = try String(contentsOfFile: Self.root + "/worker/app/components/Gallery.tsx", encoding: .utf8)
        let catalog = try JSONDecoder().decode(Catalog.self, from: Data(contentsOf: URL(fileURLWithPath: Self.root + "/spec/catalog/types.json")))
        var words: [String: [(String, String)]] = [:]
        for match in source.matches(of: /(\w+): \{ plural: "([^"]+)", about: "([^"]+)" \}/) {
            words[String(match.1), default: []].append((String(match.2), String(match.3)))
        }
        for entry in catalog.entries.values {
            if let key = entry.key, let plural = entry.plural, let about = entry.about { words[key, default: []].append((plural, about)) }
        }
        for type in GalleryType.all {
            XCTAssert(words[type.key]?.contains { $0 == (type.title, type.about) } == true, type.key)
        }
    }

    // MARK: - A thing's type

    func testTypeOfAThing() throws {
        XCTAssertEqual(GalleryType.of(try entity("application/ld+json", "Hotel"))?.key, "place")
        XCTAssertEqual(GalleryType.of(try entity("text/uri-list"))?.key, "bookmark")
        XCTAssertEqual(GalleryType.of(try entity("text/html; charset=utf-8"))?.key, "site")
        XCTAssertEqual(GalleryType.of(try entity("font/woff2"))?.key, "font")
        XCTAssertNil(GalleryType.of(try entity("text/markdown")))
        XCTAssertNil(GalleryType.of(try entity("application/ld+json", "Person")))
        XCTAssertNil(GalleryType.of(try entity("application/ld+json")))
    }

    func testAClassNewerThanTheAppIsFoundByItsAncestors() throws {
        func type(_ name: String, _ key: String, _ chain: [String]) -> CatalogType {
            CatalogType(type: name, key: key, label: name, icon: "tag", card: [], chain: chain)
        }
        let catalog = TypeCatalog(types: [type("Teahouse", "place", ["Teahouse", "Place"]), type("Zine", "zine", ["Zine", "Book"])])
        XCTAssertEqual(GalleryType.of(try entity("application/ld+json", "Teahouse"), in: catalog)?.key, "place")
        XCTAssertNil(GalleryType.of(try entity("application/ld+json", "Zine"), in: catalog))
    }

    // MARK: - The person's things

    func testThingsAreCountedOnceAcrossTheirOwnCollections() async throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: directory) }
        func row(_ id: String, _ kind: String, _ owner: String, _ role: Role) -> CollectionSummary {
            CollectionSummary(id: id, owner: Person(id: owner, handle: owner, displayName: owner), kind: kind, title: id, url: "", description: nil,
                              previews: [], itemCount: 0, role: role, visibility: nil, defaultView: nil, updatedAt: "")
        }
        func detail(_ row: CollectionSummary, _ items: [Item]) -> CollectionDetail {
            CollectionDetail(id: row.id, owner: row.owner, kind: row.kind, title: row.id, url: "", itemCount: items.count, role: row.role, items: items)
        }
        let rows = [row("S", "saved", "me", .admin), row("A", "list", "me", .admin), row("B", "list", "friend", .admin)]
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try JSONEncoder().encode(Library.Index(order: rows)).write(to: directory.appendingPathComponent("index.json"))
        let library = Library(directory: directory)
        let book = try entity("application/ld+json", "Book", id: "book")
        try await library.store(detail(rows[0], [Item(id: "1", entity: book)]))
        try await library.store(detail(rows[1], [Item(id: "2", entity: book), Item(id: "3", entity: try entity("text/html", id: "site")),
                                                 Item(id: "4", entity: try entity("text/markdown", id: "note"))]))
        try await library.store(detail(rows[2], [Item(id: "5", entity: try entity("application/ld+json", "Movie", id: "film"))]))
        let things = await library.gallery(TypeCatalog())
        XCTAssertEqual(things.mapValues { $0.map { "\($0.collection)/\($0.item.id)" } }, ["book": ["S/1"], "site": ["A/3"]])
    }

    // MARK: - The page

    func testMessagesArePartOfTheContractOrNothing() {
        XCTAssertEqual(GalleryMessage(["ready": true]), .ready)
        XCTAssertEqual(GalleryMessage(["rendered": true]), .rendered)
        XCTAssertEqual(GalleryMessage(["failed": true]), .failed)
        XCTAssertEqual(GalleryMessage(["select": "book"]), .selected(GalleryType.named("book")))
        XCTAssertEqual(GalleryMessage(["select": NSNull()]), .selected(nil))
        for body: Any in [["select": "../etc"], ["select": 3], ["ready": false], ["ready": "yes"], ["open": "https://evil.example"],
                          ["ready": true, "select": "book"], [String: Any](), "ready", 1] {
            XCTAssertNil(GalleryMessage(body), "\(body)")
        }
    }

    func testOnlyThePageItselfIsThePage() throws {
        let page = GalleryPage(origin: try XCTUnwrap(URL(string: "https://render.example")))
        XCTAssertEqual(page.url.absoluteString, "https://render.example/gallery")
        XCTAssert(page.isPage(URL(string: "https://render.example/gallery")))
        for other in ["https://render.example/", "https://render.example/gallery/x", "https://render.example/gallery?a", "http://render.example/gallery", "https://evil.example/gallery"] {
            XCTAssertFalse(page.isPage(URL(string: other)), other)
        }
        XCTAssertFalse(page.isPage(nil))
        XCTAssert(page.isOrigin(scheme: "https", host: "render.example", port: 0))
        XCTAssertFalse(page.isOrigin(scheme: "https", host: "render.example", port: 8443))
        XCTAssertFalse(page.isOrigin(scheme: "", host: "", port: 0))
    }

    func testParamsHoldOnlyCountsWordsAndColors() throws {
        let json = try XCTUnwrap(GalleryPage.params(counts: ["book": 3, "film": 0, "unknown": 4], dark: true, center: CGPoint(x: 0.4, y: -12.6)))
        let params = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any])
        XCTAssertEqual(Set(params.keys), ["types", "theme", "tokens", "origin"])
        XCTAssertEqual(params["types"] as? [String: [String: AnyHashable]], ["book": ["title": "Books", "count": 3]])
        XCTAssertEqual(params["theme"] as? String, "dark")
        XCTAssertEqual(params["tokens"] as? [String: String], DesignTokens.dark)
        XCTAssertEqual(params["origin"] as? [String: Int], ["x": 0, "y": -13])
    }
}
