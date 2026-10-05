import Foundation
import Security

/// Where the encoded `Tokens` live. The Keychain in the apps; memory in tests.
public protocol TokenBackend: Sendable {
    func read() throws -> Data?
    func write(_ data: Data) throws
    func delete() throws
}

/// The one place the app and its extensions read and write tokens.
public struct TokenStore: Sendable {
    private let backend: any TokenBackend

    public init(backend: any TokenBackend = KeychainBackend()) {
        self.backend = backend
    }

    public func load() throws -> Tokens? {
        guard let data = try backend.read() else { return nil }
        return try JSONCoding.decoder.decode(Tokens.self, from: data)
    }

    public func save(_ tokens: Tokens) throws {
        try backend.write(try JSONCoding.encoder.encode(tokens))
    }

    public func clear() throws {
        try backend.delete()
    }
}

public struct KeychainError: Error, Sendable, Equatable {
    public let status: OSStatus
}

/// One generic-password item. `accessGroup` nil leaves the item in the first
/// group the target's keychain-access-groups entitlement lists, which every
/// target here lists as the shared `com.artifact.menagerie` group; that is
/// what lets the extensions read the app's token without the team prefix
/// being spelled out in code.
public struct KeychainBackend: TokenBackend {
    public var service: String
    public var account: String
    public var accessGroup: String?

    public init(service: String = Menagerie.keychainGroup, account: String = "oauth", accessGroup: String? = nil) {
        self.service = service
        self.account = account
        self.accessGroup = accessGroup
    }

    private var query: [String: Any] {
        var q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        if let accessGroup { q[kSecAttrAccessGroup as String] = accessGroup }
        return q
    }

    public func read() throws -> Data? {
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &out)
        switch status {
        case errSecSuccess: return out as? Data
        case errSecItemNotFound: return nil
        default: throw KeychainError(status: status)
        }
    }

    public func write(_ data: Data) throws {
        // The token must be readable by an extension woken while the phone is
        // locked, so it is tied to first unlock rather than to unlocked state.
        var attributes = query
        attributes[kSecValueData as String] = data
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        var status = SecItemAdd(attributes as CFDictionary, nil)
        if status == errSecDuplicateItem {
            status = SecItemUpdate(query as CFDictionary, [kSecValueData as String: data] as CFDictionary)
        }
        guard status == errSecSuccess else { throw KeychainError(status: status) }
    }

    public func delete() throws {
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw KeychainError(status: status) }
    }
}

/// For tests and previews.
public final class MemoryBackend: TokenBackend, @unchecked Sendable {
    private let lock = NSLock()
    private var data: Data?

    public init(_ data: Data? = nil) {
        self.data = data
    }

    public func read() throws -> Data? {
        lock.withLock { data }
    }

    public func write(_ data: Data) throws {
        lock.withLock { self.data = data }
    }

    public func delete() throws {
        lock.withLock { data = nil }
    }
}
