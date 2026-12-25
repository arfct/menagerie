import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// A public OAuth client, identified by the metadata document the Worker
/// serves (worker/src/oauth/firstparty.ts).
public struct OAuthClient: Sendable, Equatable {
    public var origin: URL
    public var clientId: String
    public var redirectURI: String
    public var scope: String
    public var resource: String

    public init(origin: URL, clientId: String, redirectURI: String, scope: String, resource: String) {
        self.origin = origin
        self.clientId = clientId
        self.redirectURI = redirectURI
        self.scope = scope
        self.resource = resource
    }

    /// The iOS app. The redirect is a Universal Link so no other app can
    /// claim the return.
    public static let ios = OAuthClient(
        origin: Menagerie.origin,
        clientId: "https://menagerie.fyi/clients/ios.json",
        redirectURI: "https://menagerie.fyi/oauth/app",
        scope: "read write:collections write:social share",
        resource: "https://menagerie.fyi/mcp"
    )
}

/// What comes back on the redirect URI.
public struct OAuthCallback: Sendable, Equatable {
    public var code: String
    public var state: String

    /// Nil unless the URL is the client's redirect with a code and state.
    public init?(url: URL, client: OAuthClient = .ios) {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false),
              let redirect = URLComponents(string: client.redirectURI),
              parts.host?.lowercased() == redirect.host?.lowercased(),
              parts.path == redirect.path,
              let code = parts.queryItems?.first(where: { $0.name == "code" })?.value, !code.isEmpty,
              let state = parts.queryItems?.first(where: { $0.name == "state" })?.value, !state.isEmpty
        else { return nil }
        self.code = code
        self.state = state
    }
}

/// Builds the authorize URL and talks to /oauth/token and /oauth/revoke.
public struct OAuthFlow: Sendable {
    public let client: OAuthClient
    private let transport: HTTPTransport
    private let now: @Sendable () -> Date

    public init(client: OAuthClient = .ios, transport: HTTPTransport = .urlSession,
                now: @escaping @Sendable () -> Date = { Date() }) {
        self.client = client
        self.transport = transport
        self.now = now
    }

    public func authorizationURL(pkce: PKCE, state: String) -> URL {
        var parts = URLComponents(url: client.origin.appendingPathComponent("oauth/authorize"), resolvingAgainstBaseURL: false)!
        parts.queryItems = [
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "client_id", value: client.clientId),
            URLQueryItem(name: "redirect_uri", value: client.redirectURI),
            URLQueryItem(name: "scope", value: client.scope),
            URLQueryItem(name: "resource", value: client.resource),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "code_challenge", value: pkce.challenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
        ]
        return parts.url!
    }

    public func exchange(code: String, pkce: PKCE) async throws -> Tokens {
        try await token([
            "grant_type": "authorization_code",
            "client_id": client.clientId,
            "code": code,
            "code_verifier": pkce.verifier,
            "redirect_uri": client.redirectURI,
        ])
    }

    /// Rotates: the server revokes the old pair, so the result must be saved.
    public func refresh(_ refreshToken: String) async throws -> Tokens {
        try await token([
            "grant_type": "refresh_token",
            "client_id": client.clientId,
            "refresh_token": refreshToken,
        ])
    }

    /// RFC 7009: revoking the refresh token also revokes its access token.
    public func revoke(_ token: String) async throws {
        var request = URLRequest(url: client.origin.appendingPathComponent("oauth/revoke"))
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data(Self.formEncode(["token": token, "client_id": client.clientId]).utf8)
        let (data, response) = try await transport.send(request)
        guard (200..<300).contains(response.statusCode) else { throw Self.oauthError(data, status: response.statusCode) }
    }

    private func token(_ form: [String: String]) async throws -> Tokens {
        var request = URLRequest(url: client.origin.appendingPathComponent("oauth/token"))
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.httpBody = Data(Self.formEncode(form).utf8)
        let (data, response) = try await transport.send(request)
        guard (200..<300).contains(response.statusCode) else { throw Self.oauthError(data, status: response.statusCode) }
        do {
            return Tokens(try JSONCoding.decoder.decode(TokenResponse.self, from: data), now: now())
        } catch {
            throw APIError.decoding(String(describing: error))
        }
    }

    private static func oauthError(_ data: Data, status: Int) -> APIError {
        if let body = try? JSONCoding.decoder.decode(OAuthErrorBody.self, from: data) {
            return .oauth(code: body.error, description: body.errorDescription)
        }
        return .http(status: status, message: nil)
    }

    static func formEncode(_ form: [String: String]) -> String {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return form.keys.sorted().map { key in
            let value = form[key]!.addingPercentEncoding(withAllowedCharacters: allowed) ?? ""
            return "\(key)=\(value)"
        }.joined(separator: "&")
    }
}
