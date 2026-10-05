import CryptoKit
import Foundation

/// RFC 7636: a random verifier and its S256 challenge.
public struct PKCE: Sendable, Equatable {
    public let verifier: String

    public init() {
        self.verifier = PKCE.base64URL(PKCE.randomBytes(32))
    }

    public init(verifier: String) {
        self.verifier = verifier
    }

    public var challenge: String {
        PKCE.challenge(for: verifier)
    }

    public static func challenge(for verifier: String) -> String {
        base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))
    }

    /// The `state` parameter: opaque, unguessable, compared on return.
    public static func randomState() -> String {
        base64URL(randomBytes(16))
    }

    static func base64URL(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    private static func randomBytes(_ count: Int) -> Data {
        Data((0..<count).map { _ in UInt8.random(in: .min ... .max) })
    }
}
