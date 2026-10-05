import Foundation

/// What the Keychain holds: the 24-hour access token, the 90-day refresh
/// token that replaces it, and when the access token stops working.
public struct Tokens: Codable, Sendable, Equatable {
    public var access: String
    public var refresh: String
    public var expiresAt: Date

    public init(access: String, refresh: String, expiresAt: Date) {
        self.access = access
        self.refresh = refresh
        self.expiresAt = expiresAt
    }

    init(_ response: TokenResponse, now: Date) {
        self.init(access: response.accessToken, refresh: response.refreshToken,
                  expiresAt: now.addingTimeInterval(response.expiresIn))
    }

    /// A minute of leeway, so a token about to expire is not sent on a request
    /// that then fails.
    public func isExpired(at now: Date = Date(), leeway: TimeInterval = 60) -> Bool {
        now.addingTimeInterval(leeway) >= expiresAt
    }
}
