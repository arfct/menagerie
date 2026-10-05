import Foundation

/// What the API client needs from whoever holds the tokens.
public protocol TokenProvider: Sendable {
    /// A usable access token, refreshed first if it has expired.
    func accessToken() async throws -> String
    /// A fresh access token after a 401, whatever the stored expiry says.
    func refreshAccessToken() async throws -> String
}

/// The token store and the OAuth flow together: refreshes, completes a
/// sign-in, signs out. An actor so two callers cannot both rotate the one
/// refresh token.
public actor AuthSession: TokenProvider {
    private let store: TokenStore
    private let flow: OAuthFlow

    public init(store: TokenStore = TokenStore(), flow: OAuthFlow = OAuthFlow()) {
        self.store = store
        self.flow = flow
    }

    public var isSignedIn: Bool {
        (try? store.load()) != nil
    }

    public func accessToken() async throws -> String {
        guard let tokens = try store.load() else { throw APIError.signedOut }
        if tokens.isExpired() { return try await rotate(tokens) }
        return tokens.access
    }

    public func refreshAccessToken() async throws -> String {
        guard let tokens = try store.load() else { throw APIError.signedOut }
        return try await rotate(tokens)
    }

    public func complete(code: String, pkce: PKCE) async throws {
        try store.save(try await flow.exchange(code: code, pkce: pkce))
    }

    /// Revocation is best effort: the Keychain is cleared whether or not the
    /// server could be reached.
    public func signOut() async {
        if let tokens = try? store.load() {
            try? await flow.revoke(tokens.refresh)
        }
        try? store.clear()
    }

    private func rotate(_ tokens: Tokens) async throws -> String {
        do {
            let fresh = try await flow.refresh(tokens.refresh)
            try store.save(fresh)
            return fresh.access
        } catch APIError.oauth(let code, _) where code == "invalid_grant" {
            // The refresh token is revoked or expired: only a new sign-in helps.
            try? store.clear()
            throw APIError.signedOut
        }
    }
}
