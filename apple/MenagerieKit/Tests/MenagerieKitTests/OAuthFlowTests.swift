import XCTest
@testable import MenagerieKit

final class OAuthFlowTests: XCTestCase {
    let pkce = PKCE(verifier: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")

    func testAuthorizationURLCarriesEveryParameter() throws {
        let url = OAuthFlow(client: .ios).authorizationURL(pkce: pkce, state: "s-123")
        let parts = try XCTUnwrap(URLComponents(url: url, resolvingAgainstBaseURL: false))
        XCTAssertEqual(parts.host, "menagerie.fyi")
        XCTAssertEqual(parts.path, "/oauth/authorize")
        let q = Dictionary(uniqueKeysWithValues: parts.queryItems!.map { ($0.name, $0.value ?? "") })
        XCTAssertEqual(q["response_type"], "code")
        XCTAssertEqual(q["client_id"], "https://menagerie.fyi/clients/ios.json")
        XCTAssertEqual(q["redirect_uri"], "https://menagerie.fyi/oauth/app")
        XCTAssertEqual(q["scope"], "read write:collections write:social share")
        XCTAssertEqual(q["resource"], "https://menagerie.fyi/mcp")
        XCTAssertEqual(q["state"], "s-123")
        XCTAssertEqual(q["code_challenge"], "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
        XCTAssertEqual(q["code_challenge_method"], "S256")
    }

    func testCallbackParsesTheUniversalLink() {
        let cb = OAuthCallback(url: URL(string: "https://menagerie.fyi/oauth/app?code=abc&state=s-123")!)
        XCTAssertEqual(cb?.code, "abc")
        XCTAssertEqual(cb?.state, "s-123")
        XCTAssertNil(OAuthCallback(url: URL(string: "https://menagerie.fyi/oauth/app?error=access_denied")!))
        XCTAssertNil(OAuthCallback(url: URL(string: "https://menagerie.fyi/e/123?code=abc&state=s")!))
    }

    func testExchangePostsTheFormAndStoresExpiry() async throws {
        let now = Date(timeIntervalSince1970: 1_700_000_000)
        let server = RecordingTransport([(("POST", "/oauth/token"), 200, try fixture("token"))])
        let flow = OAuthFlow(client: .ios, transport: server.transport, now: { now })
        let tokens = try await flow.exchange(code: "the-code", pkce: pkce)
        XCTAssertEqual(tokens, Tokens(access: "access-2", refresh: "refresh-2", expiresAt: now.addingTimeInterval(86400)))

        let request = server.requests[0]
        XCTAssertEqual(request.value(forHTTPHeaderField: "Content-Type"), "application/x-www-form-urlencoded")
        let form = String(decoding: request.httpBody!, as: UTF8.self)
        XCTAssertEqual(form, "client_id=https%3A%2F%2Fmenagerie.fyi%2Fclients%2Fios.json&code=the-code&code_verifier=dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk&grant_type=authorization_code&redirect_uri=https%3A%2F%2Fmenagerie.fyi%2Foauth%2Fapp")
    }

    func testRefreshRotatesAndInvalidGrantSignsOut() async throws {
        let store = TokenStore(backend: MemoryBackend())
        try store.save(Tokens(access: "old", refresh: "refresh-1", expiresAt: .distantPast))
        let server = RecordingTransport([
            (("POST", "/oauth/token"), 200, try fixture("token")),
            (("POST", "/oauth/token"), 400, Data(#"{"error":"invalid_grant","error_description":"Refresh token expired or revoked"}"#.utf8)),
        ])
        let session = AuthSession(store: store, flow: OAuthFlow(transport: server.transport))

        let access = try await session.accessToken()
        XCTAssertEqual(access, "access-2")
        XCTAssertEqual(try store.load()?.refresh, "refresh-2")
        XCTAssertTrue(String(decoding: server.requests[0].httpBody!, as: UTF8.self).contains("grant_type=refresh_token&refresh_token=refresh-1"))

        do {
            _ = try await session.refreshAccessToken()
            XCTFail("expected signedOut")
        } catch APIError.signedOut {
            XCTAssertNil(try store.load())
        }
    }

    func testTokensExpiryHasLeeway() {
        let t = Tokens(access: "a", refresh: "r", expiresAt: Date(timeIntervalSince1970: 1000))
        XCTAssertFalse(t.isExpired(at: Date(timeIntervalSince1970: 900)))
        XCTAssertTrue(t.isExpired(at: Date(timeIntervalSince1970: 950)))
    }
}
