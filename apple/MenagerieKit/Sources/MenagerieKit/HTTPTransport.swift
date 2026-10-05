import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// One function from request to response, so tests replace the network with
/// a closure instead of a URLProtocol.
public struct HTTPTransport: Sendable {
    public typealias Send = @Sendable (URLRequest) async throws -> (Data, HTTPURLResponse)

    public let send: Send

    public init(_ send: @escaping Send) {
        self.send = send
    }

    public static let urlSession = HTTPTransport { request in
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw APIError.notHTTP }
        return (data, http)
    }
}

public enum APIError: Error, Sendable, Equatable {
    /// No tokens in the store; the person has to sign in through the app.
    case signedOut
    /// A 401 that one refresh did not cure.
    case unauthorized
    case http(status: Int, message: String?)
    case oauth(code: String, description: String?)
    case notHTTP
    case decoding(String)
}

extension APIError: LocalizedError {
    public var errorDescription: String? {
        switch self {
        case .signedOut: return "Sign in to Menagerie in the app first."
        case .unauthorized: return "Menagerie signed you out. Sign in again in the app."
        case .http(let status, let message): return message ?? "Menagerie answered \(status)."
        case .oauth(let code, let description): return description ?? code
        case .notHTTP: return "No response from Menagerie."
        case .decoding(let detail): return "Unexpected response from Menagerie: \(detail)"
        }
    }
}
