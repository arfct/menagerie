import XCTest
@testable import MenagerieKit

final class MenagerieAPITests: XCTestCase {
    func testResolveDecodesCandidatesAndSendsTheHint() async throws {
        let server = RecordingTransport([(("POST", "/api/entities/resolve"), 200, try fixture("resolve"))])
        let api = MenagerieAPI(tokens: FixedTokens(), transport: server.transport)
        let candidates = try await api.resolve(ResolveHint(url: "https://tartinebakery.com", body: "{\"@type\":\"Bakery\"}"))

        XCTAssertEqual(candidates.count, 2)
        XCTAssertEqual(candidates[0].title, "Tartine Bakery")
        XCTAssertEqual(candidates[0].confidence, 0.96)
        XCTAssertEqual(candidates[0].entityInput?.subtype, "Bakery")
        XCTAssertEqual(candidates[1].entityId, "01J9Q6Z2M5N7P8R9S0T1V2W3X4")
        XCTAssertNil(candidates[1].entityInput)

        XCTAssertEqual(server.requests[0].value(forHTTPHeaderField: "Authorization"), "Bearer access-1")
        let body = server.body(of: 0)
        XCTAssertEqual(body["type"] as? String, "application/ld+json")
        let hint = body["hint"] as? [String: Any]
        XCTAssertEqual(hint?["url"] as? String, "https://tartinebakery.com")
        XCTAssertEqual(hint?["body"] as? String, "{\"@type\":\"Bakery\"}")
        XCTAssertNil(hint?["text"])
    }

    func testClearChoiceFollowsTheWebRule() throws {
        let candidates = try JSONCoding.decoder.decode(ResolveResponse.self, from: fixture("resolve")).candidates
        XCTAssertEqual(Candidate.clearChoice(among: candidates)?.title, "Tartine Bakery")
        var close = candidates
        close[1].confidence = 0.9
        XCTAssertNil(Candidate.clearChoice(among: close))
        XCTAssertEqual(Candidate.clearChoice(among: [close[1]])?.entityId, "01J9Q6Z2M5N7P8R9S0T1V2W3X4")
        XCTAssertNil(Candidate.clearChoice(among: []))
    }

    func testLinkFallbackMatchesTheWebTitle() {
        let link = Candidate.link(URL(string: "https://www.example.com/things/1")!)
        XCTAssertEqual(link.mediaType, "text/uri-list")
        XCTAssertEqual(link.title, "example.com/things/1")
        XCTAssertEqual(link.entityInput?.aliases, ["https://www.example.com/things/1"])
    }

    func testAddItemsEncodesBothFormsAndDecodesTheResult() async throws {
        let server = RecordingTransport([(("POST", "/api/collections/01J9Q8LIST000000000000000A/items"), 200, try fixture("add-items"))])
        let api = MenagerieAPI(tokens: FixedTokens(), transport: server.transport)
        let candidates = try JSONCoding.decoder.decode(ResolveResponse.self, from: fixture("resolve")).candidates
        let result = try await api.addItems(to: "01J9Q8LIST000000000000000A", candidates.compactMap(\.itemInput))

        XCTAssertEqual(result.added.first?.entity.id, "01J9Q7A1B2C3D4E5F6G7H8J9KA")
        XCTAssertEqual(result.added.first?.entity.title, "Tartine Bakery")
        XCTAssertEqual(result.skipped, ["01J9Q6Z2M5N7P8R9S0T1V2W3X4"])

        let items = server.body(of: 0)["items"] as? [[String: Any]]
        XCTAssertEqual(items?.count, 2)
        let entity = items?[0]["entity"] as? [String: Any]
        XCTAssertEqual(entity?["media_type"] as? String, "application/ld+json")
        XCTAssertEqual(entity?["title"] as? String, "Tartine Bakery")
        XCTAssertNil(entity?["bytes_base64"])
        XCTAssertEqual(items?[1]["entity_id"] as? String, "01J9Q6Z2M5N7P8R9S0T1V2W3X4")
    }

    func testCollectionsAndSavedDecode() async throws {
        let server = RecordingTransport([
            (("GET", "/api/collections"), 200, try fixture("collections")),
            (("GET", "/api/me/saved"), 200, try fixture("saved")),
            (("GET", "/api/me"), 200, try fixture("me")),
        ])
        let api = MenagerieAPI(tokens: FixedTokens(), transport: server.transport)

        let collections = try await api.collections()
        XCTAssertEqual(collections.map(\.title), ["Bakeries", "Ada's coffee", "Trip to Lisbon"])
        XCTAssertEqual(collections.filter(\.role.canAdd).map(\.title), ["Bakeries", "Trip to Lisbon"])

        let saved = try await api.savedCollection()
        XCTAssertEqual(saved.id, "01J9Q8SAVED00000000000000A")
        XCTAssertEqual(saved.kind, "saved")
        XCTAssertEqual(saved.itemCount, 41)
        XCTAssertEqual(server.requests[1].url?.query, "limit=0")

        let me = try await api.me()
        XCTAssertEqual(me.handle, "nj")
        XCTAssertEqual(me.displayName, "Nicholas")
    }

    func testRetriesOnceAfter401ThenFails() async throws {
        let server = RecordingTransport([
            (("GET", "/api/me"), 401, Data()),
            (("GET", "/api/me"), 200, try fixture("me")),
        ])
        let api = MenagerieAPI(tokens: FixedTokens(), transport: server.transport)
        _ = try await api.me()
        XCTAssertEqual(server.requests.map { $0.value(forHTTPHeaderField: "Authorization") }, ["Bearer access-1", "Bearer access-2"])

        let stubborn = RecordingTransport([(("GET", "/api/me"), 401, Data())])
        do {
            _ = try await MenagerieAPI(tokens: FixedTokens(), transport: stubborn.transport).me()
            XCTFail("expected unauthorized")
        } catch APIError.unauthorized {
            XCTAssertEqual(stubborn.requests.count, 2)
        }
    }

    func testCreateEntityPostsTheInput() async throws {
        let entity = #"{"id":"01J9Q7A1B2C3D4E5F6G7H8J9KA","media_type":"image/jpeg","content_hash":"ab","size":3,"title":"Photo","created_at":"2026-10-05T12:00:00Z"}"#
        let server = RecordingTransport([(("POST", "/api/entities"), 201, Data(entity.utf8))])
        let api = MenagerieAPI(tokens: FixedTokens(), transport: server.transport)
        let created = try await api.createEntity(EntityInput(mediaType: "image/jpeg", bytesBase64: "AAEC", title: "Photo"))
        XCTAssertEqual(created.id, "01J9Q7A1B2C3D4E5F6G7H8J9KA")
        XCTAssertEqual(server.body(of: 0)["bytes_base64"] as? String, "AAEC")
    }
}
