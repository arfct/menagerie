import XCTest
@testable import MenagerieKit

final class ThumbnailTests: XCTestCase {
    private var directory: URL!

    override func setUp() {
        directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    }

    override func tearDown() {
        try? FileManager.default.removeItem(at: directory)
    }

    private func palette(hash: String? = "h1", body: String? = "{}") -> Entity {
        var entity = Entity(id: "E", mediaType: "application/ld+json", subtype: "Palette", body: body)
        entity.contentHash = hash
        return entity
    }

    private func key(_ entity: Entity? = nil, version: String = "v1", pixels: Int = 540, dark: Bool = false) -> ThumbnailKey {
        ThumbnailKey(entity: entity ?? palette(), script: "/r/colors.js", version: version, pixels: pixels, dark: dark)!
    }

    private func named(_ name: String) -> ThumbnailKey { key(palette(hash: name)) }

    // MARK: - Key

    func testAKeyChangesWithWhatThePictureDependsOnAndNothingElse() {
        var renamed = palette()
        renamed.title = "Another name"
        renamed.id = "F"
        XCTAssertEqual(key(), key(renamed))
        let others = [key(palette(hash: "h2")), key(version: "v2"), key(pixels: 360), key(dark: true)]
        XCTAssertEqual(Set(others + [key()]).count, 5)
    }

    func testAKeyWithNoContentHashUsesTheBody() {
        XCTAssertNotEqual(key(palette(hash: nil, body: "a")), key(palette(hash: nil, body: "b")))
        XCTAssertNil(ThumbnailKey(entity: palette(hash: nil, body: nil), script: "s", version: "v", pixels: 1, dark: false))
    }

    func testAKeyIsASafeFileName() {
        XCTAssertNotNil(key(palette(hash: "../../etc/passwd")).name.wholeMatch(of: /[0-9a-f]{64}/))
    }

    // MARK: - What may be drawn

    private func catalog() throws -> TypeCatalog {
        let json = #"""
        {"origin":"https://render.example","renderers":{
          "application/ld+json;Palette":{"script":"https://render.example/r/colors.js","modes":["one","preview"],"trust":"page"},
          "text/html":{"script":"https://render.example/r/html.js","modes":["one","edit","preview"],"trust":"frame","scripts":{"preview":"https://render.example/r/site.js"}},
          "text/x-old":{"script":"https://render.example/r/old.js","modes":["one","preview"]},
          "text/x-classic":{"script":"https://render.example/r/x/classic.js","modes":["one","preview"],"trust":"page","source":"x"},
          "text/plain":{"script":"https://render.example/r/text.js","modes":["one","preview"],"trust":"page"},
          "application/json":{"script":"https://render.example/r/json.js","modes":["one"],"trust":"page"},
          "*/*":{"script":"https://render.example/r/text.js","modes":["one"],"trust":"page"}}}
        """#
        return TypeCatalog(registry: try JSONDecoder().decode(RendererRegistry.self, from: Data(json.utf8)))
    }

    func testFrameTrustedThingsAreNeverDrawn() throws {
        let catalog = try catalog()
        func script(_ type: String, _ subtype: String? = nil) -> String? {
            catalog.previewScript(of: Entity(id: "E", mediaType: type, subtype: subtype, body: "x"))
        }
        XCTAssertEqual(script("application/ld+json", "Palette"), "/r/colors.js")
        XCTAssertNil(script("text/html"), "a preview script of its own does not let a site in")
        XCTAssertNil(script("text/html; charset=utf-8"))
        XCTAssertNil(script("TEXT/HTML"))
        XCTAssertNil(script("text/x-old"), "an entry that doesn't say its trust is not trusted")
        XCTAssertNil(script("text/x-classic"))
        XCTAssertNil(script("application/json"), "no preview mode")
        XCTAssertNil(script("image/png"))
        XCTAssertEqual(script("text/x-diff"), "/r/text.js")
        XCTAssertNil(TypeCatalog().previewScript(of: palette()))
        XCTAssertNotNil(catalog.previewScript(of: Entity(id: "E", mediaType: "text/plain")), "its text can be read")
    }

    func testAnOlderRenderOriginHasNoVersions() throws {
        XCTAssertNil(try JSONDecoder().decode(RendererVersions.self, from: Data(#"{"renderers":{}}"#.utf8)).versions)
    }

    // MARK: - Queue

    func testWhatIsOnScreenComesFirstInOrder() {
        var queue = ThumbnailQueue()
        queue.expect(["a", "b", "c", "d"].map(named))
        queue.show(named("c"))
        queue.show(named("b"))
        XCTAssertEqual((0..<5).map { _ in queue.next() }, [named("c"), named("b"), named("a"), named("d"), nil])
    }

    func testAScrolledAwayTileLosesItsPlaceUnlessAnotherShowsTheSameThing() {
        var queue = ThumbnailQueue()
        queue.show(named("a"))
        queue.show(named("b"))
        queue.show(named("b"))
        queue.hide(named("a"))
        queue.hide(named("b"))
        XCTAssertEqual(queue.next(), named("b"))
        XCTAssertNil(queue.next())
        queue.hide(named("b"))
        XCTAssertTrue(queue.isEmpty)
    }

    func testANewExpectedListReplacesTheLast() {
        var queue = ThumbnailQueue()
        queue.expect([named("a")])
        queue.expect([named("b")])
        XCTAssertEqual(queue.next(), named("b"))
        XCTAssertNil(queue.next())
    }

    // MARK: - Cache

    func testPicturesAndVersionsOutliveTheApp() async {
        let cache = ThumbnailCache(directory: directory)
        await cache.store(Data("png".utf8), for: named("a"))
        await cache.store(versions: ["/r/colors.js": "v1"])
        let reopened = ThumbnailCache(directory: directory)
        let data = await reopened.data(for: named("a"))
        XCTAssertEqual(data, Data("png".utf8))
        let versions = await reopened.versions
        XCTAssertEqual(versions, ["/r/colors.js": "v1"])
        let other = await reopened.data(for: named("b"))
        XCTAssertNil(other)
    }

    func testTheLeastRecentlyShownGoFirst() async throws {
        let cache = ThumbnailCache(directory: directory, limit: 100)
        for (age, name) in ["c", "b", "a"].enumerated() {
            await cache.store(Data(count: 30), for: named(name))
            try FileManager.default.setAttributes([.modificationDate: Date(timeIntervalSinceNow: -100 * Double(age + 1))],
                                                  ofItemAtPath: directory.appendingPathComponent(named(name).name + ".png").path)
        }
        // "a" is the oldest until it is shown.
        _ = await cache.data(for: named("a"))
        await cache.store(Data(count: 30), for: named("d"))
        var kept: [String] = []
        for name in ["a", "b", "c", "d"] where await cache.contains(named(name)) { kept.append(name) }
        XCTAssertEqual(kept, ["a", "d"], "120 bytes come down to 80 or fewer, oldest first")
        await cache.store(Data(count: 101), for: named("huge"))
        let huge = await cache.contains(named("huge"))
        XCTAssertFalse(huge)
    }

    func testClearingLeavesNothing() async {
        let cache = ThumbnailCache(directory: directory)
        await cache.store(Data("png".utf8), for: named("a"))
        await cache.clear()
        XCTAssertFalse(FileManager.default.fileExists(atPath: directory.path))
        await cache.store(Data("png".utf8), for: named("b"))
        let after = await cache.data(for: named("b"))
        XCTAssertNotNil(after)
    }
}
