import CryptoKit
import Foundation

// Pictures the app draws for things that have none (plans/76, Drawn
// pictures): which things may be drawn, what a picture is kept under, the
// order they are drawn in, and the files.

extension TypeCatalog {
    /// The path of the script that draws a thing's preview, or nil when the
    /// shared page may not draw it. A frame-trusted type runs its own code, so
    /// it never goes there, whatever its entry says about previews. The entry
    /// is found as `lookup` in renderers/src/registry.js finds it, because
    /// that is what the page draws with.
    public func previewScript(of entity: Entity) -> String? {
        guard let entry = registryEntry(for: entity), entry.trust == "page", entry.source == nil,
              entry.modes?.contains("preview") == true, entity.body != nil || Self.isText(entity.mediaType), let script = entry.script else { return nil }
        return URL(string: script)?.path
    }

    /// Whether the bytes are text, the only kind the page takes from an app.
    private static func isText(_ mediaType: String) -> Bool {
        let type = mediaType.lowercased().split(separator: ";").first.map(String.init) ?? ""
        return type.hasPrefix("text/") || type.hasSuffix("+json") || type.hasSuffix("+xml")
            || ["application/json", "application/xml", "application/toml", "application/yaml"].contains(type)
    }

    private func registryEntry(for entity: Entity) -> RendererRegistry.Entry? {
        guard let entries = registry?.renderers else { return nil }
        let type = entity.mediaType.lowercased().split(separator: ";").first.map(String.init) ?? ""
        if let subtype = entity.subtype, let entry = entries["\(type);\(subtype)"] { return entry }
        if let entry = entries[type] { return entry }
        if type.hasSuffix("+json") || type == "application/json", let entry = entries["application/json"] { return entry }
        if type.hasPrefix("text/"), let entry = entries["text/plain"] { return entry }
        return entries["*/*"]
    }
}

/// `versions` in the render origin's renderers.json: a hash of each script. A
/// render origin from before batch mode has none.
public struct RendererVersions: Codable, Sendable, Equatable {
    public var versions: [String: String]?
}

/// What a drawn picture depends on. Any change makes another picture.
public struct ThumbnailKey: Hashable, Sendable {
    /// The file's name: a hash, so nothing from the server names a path.
    public let name: String

    public init?(entity: Entity, script: String, version: String, pixels: Int, dark: Bool) {
        guard let content = entity.contentHash ?? entity.body.map({ Self.hash($0) }) else { return nil }
        name = Self.hash([content, entity.mediaType, entity.subtype ?? "", script, version, String(pixels), dark ? "dark" : "light"]
            .joined(separator: "\n"))
    }

    private static func hash(_ text: String) -> String {
        SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined()
    }
}

/// What to draw next: things on screen in the order they appeared, then the
/// rest of the open collection.
public struct ThumbnailQueue: Sendable {
    private var showing: [ThumbnailKey: Int] = [:]
    private var order: [ThumbnailKey] = []
    private var expected: [ThumbnailKey] = []

    public init() {}

    public var isEmpty: Bool { order.isEmpty && expected.isEmpty }

    /// A tile for it came on screen.
    public mutating func show(_ key: ThumbnailKey) {
        showing[key, default: 0] += 1
        if showing[key] == 1 { order.append(key) }
    }

    /// A tile for it went away; with no other, it loses its place.
    public mutating func hide(_ key: ThumbnailKey) {
        guard let count = showing[key] else { return }
        showing[key] = count > 1 ? count - 1 : nil
        if count == 1 { order.removeAll { $0 == key } }
    }

    /// The things to draw while nothing on screen waits, in place of the last such list.
    public mutating func expect(_ keys: [ThumbnailKey]) { expected = keys }

    /// Takes the next one out of the queue.
    public mutating func next() -> ThumbnailKey? {
        guard let key = order.first ?? expected.first else { return nil }
        remove(key)
        return key
    }

    public mutating func remove(_ key: ThumbnailKey) {
        showing[key] = nil
        order.removeAll { $0 == key }
        expected.removeAll { $0 == key }
    }
}

/// The drawn pictures on disk, the least recently shown dropped first.
public actor ThumbnailCache {
    private let directory: URL
    private let limit: Int
    /// Bytes on disk, counted at the first write.
    private var size: Int?

    public init(directory: URL, limit: Int = 64 << 20) {
        self.directory = directory
        self.limit = limit
    }

    public static func standard() -> ThumbnailCache {
        ThumbnailCache(directory: URL.cachesDirectory.appendingPathComponent("Thumbnails", isDirectory: true))
    }

    public func data(for key: ThumbnailKey) -> Data? {
        let file = file(key)
        guard let data = try? Data(contentsOf: file) else { return nil }
        try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: file.path)
        return data
    }

    public func contains(_ key: ThumbnailKey) -> Bool { FileManager.default.fileExists(atPath: file(key).path) }

    public func store(_ data: Data, for key: ThumbnailKey) {
        guard data.count <= limit else { return }
        let before = size ?? files().reduce(0) { $0 + $1.size }
        let replaced = (try? file(key).resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
        guard write(data, to: file(key)) else { return }
        size = before - replaced + data.count
        if size! > limit { evict() }
    }

    /// The scripts' versions as last read, so the pictures are found with no connection.
    public var versions: [String: String] {
        guard let data = try? Data(contentsOf: versionsFile) else { return [:] }
        return (try? JSONDecoder().decode([String: String].self, from: data)) ?? [:]
    }

    public func store(versions: [String: String]) {
        if let data = try? JSONEncoder().encode(versions) { _ = write(data, to: versionsFile) }
    }

    /// Another account's things must not be here after a sign-out.
    public func clear() {
        try? FileManager.default.removeItem(at: directory)
        size = nil
    }

    // MARK: - Files

    private var versionsFile: URL { directory.appendingPathComponent("versions.json") }
    private func file(_ key: ThumbnailKey) -> URL { directory.appendingPathComponent(key.name + ".png") }

    private func files() -> [(url: URL, size: Int, used: Date)] {
        let keys: Set<URLResourceKey> = [.fileSizeKey, .contentModificationDateKey]
        let found = (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: Array(keys))) ?? []
        return found.filter { $0.pathExtension == "png" }.map { url in
            let values = try? url.resourceValues(forKeys: keys)
            return (url, values?.fileSize ?? 0, values?.contentModificationDate ?? .distantPast)
        }
    }

    /// Down to four fifths, so a full cache isn't trimmed on every write.
    private func evict() {
        let all = files().sorted { $0.used < $1.used }
        var total = all.reduce(0) { $0 + $1.size }
        for old in all where total > limit / 5 * 4 {
            if (try? FileManager.default.removeItem(at: old.url)) != nil { total -= old.size }
        }
        size = total
    }

    private func write(_ data: Data, to url: URL) -> Bool {
        var options: Data.WritingOptions = [.atomic]
        #if os(iOS)
        options.insert(.completeFileProtectionUntilFirstUserAuthentication)
        #endif
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        return (try? data.write(to: url, options: options)) != nil
    }
}
