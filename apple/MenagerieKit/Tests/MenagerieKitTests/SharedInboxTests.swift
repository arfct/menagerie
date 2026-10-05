import XCTest
@testable import MenagerieKit

final class SharedInboxTests: XCTestCase {
    func testRoundTripKeepsOrderAndEmpties() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("inbox-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: dir) }
        let inbox = SharedInbox(directory: dir)
        XCTAssertEqual(inbox.pendingCount, 0)
        XCTAssertEqual(try inbox.drain(), [])

        let first = EntityInput(mediaType: "image/jpeg", bytesBase64: "AAEC", title: "One")
        let second = EntityInput(mediaType: "text/plain", body: "two", title: "Two")
        try inbox.write(first)
        try inbox.write(second)
        try Data("not json".utf8).write(to: dir.appendingPathComponent("zzz-broken.json"))
        XCTAssertEqual(inbox.pendingCount, 3)

        XCTAssertEqual(try inbox.drain(), [first, second])
        XCTAssertEqual(inbox.pendingCount, 0)
        XCTAssertFalse(FileManager.default.fileExists(atPath: dir.appendingPathComponent("zzz-broken.json").path))
    }

    func testTokenStoreRoundTrip() throws {
        let store = TokenStore(backend: MemoryBackend())
        XCTAssertNil(try store.load())
        let tokens = Tokens(access: "a", refresh: "r", expiresAt: Date(timeIntervalSince1970: 1_700_000_000))
        try store.save(tokens)
        XCTAssertEqual(try store.load(), tokens)
        try store.clear()
        XCTAssertNil(try store.load())
    }
}
