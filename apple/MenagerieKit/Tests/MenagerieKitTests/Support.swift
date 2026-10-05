import Foundation
@testable import MenagerieKit

func fixture(_ name: String) throws -> Data {
    let url = try XCTUnwrapURL(Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Fixtures"), name)
    return try Data(contentsOf: url)
}

struct MissingFixture: Error { let name: String }

func XCTUnwrapURL(_ url: URL?, _ name: String) throws -> URL {
    guard let url else { throw MissingFixture(name: name) }
    return url
}

/// A transport that answers from a table of routes and records what it saw.
final class RecordingTransport: @unchecked Sendable {
    typealias Route = (method: String, path: String)
    private let lock = NSLock()
    private(set) var requests: [URLRequest] = []
    private var responses: [(Route, Int, Data)]

    init(_ responses: [(Route, Int, Data)]) {
        self.responses = responses
    }

    var transport: HTTPTransport {
        HTTPTransport { [self] request in
            lock.withLock { requests.append(request) }
            let path = request.url!.path
            let method = request.httpMethod ?? "GET"
            let hit = lock.withLock { () -> (Int, Data)? in
                guard let i = responses.firstIndex(where: { $0.0.method == method && $0.0.path == path }) else { return nil }
                let r = responses[i]
                if responses.count > 1 { responses.remove(at: i) }
                return (r.1, r.2)
            }
            guard let (status, data) = hit else { throw APIError.http(status: 599, message: "no stub for \(method) \(path)") }
            let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!
            return (data, response)
        }
    }

    func body(of index: Int) -> [String: Any] {
        let data = requests[index].httpBody ?? Data()
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    }
}

struct FixedTokens: TokenProvider {
    var access: String = "access-1"
    var refreshed: String = "access-2"
    func accessToken() async throws -> String { access }
    func refreshAccessToken() async throws -> String { refreshed }
}
