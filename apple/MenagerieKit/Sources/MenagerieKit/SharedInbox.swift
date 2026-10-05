import Foundation

/// A drop box in the App Group container: the share extension writes entity
/// inputs in, the app posts them when it next comes to the foreground.
///
/// Images and files go this way rather than straight to the API because an
/// extension gets little memory and may be killed mid-upload; a file on disk
/// survives that. Each item is one JSON file holding an `EntityInput`, named
/// by a timestamp so a sort reproduces the order they were shared in.
public struct SharedInbox: Sendable {
    private let directory: URL

    public init(directory: URL) {
        self.directory = directory
    }

    /// Nil when the App Group entitlement is missing; callers degrade.
    public static func shared() -> SharedInbox? {
        guard let container = FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: Menagerie.appGroup) else { return nil }
        return SharedInbox(directory: container.appendingPathComponent("inbox", isDirectory: true))
    }

    public var pendingCount: Int {
        files().count
    }

    @discardableResult
    public func write(_ entity: EntityInput) throws -> URL {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let stamp = String(format: "%020llu", DispatchTime.now().uptimeNanoseconds)
        let url = directory.appendingPathComponent("\(stamp)-\(UUID().uuidString).json")
        try JSONCoding.encoder.encode(entity).write(to: url, options: .atomic)
        return url
    }

    /// Every pending item in write order, each removed as it is read. An
    /// unreadable file is removed too, so one bad item cannot wedge the inbox.
    public func drain() throws -> [EntityInput] {
        var drained: [EntityInput] = []
        for url in files() {
            defer { try? FileManager.default.removeItem(at: url) }
            if let data = try? Data(contentsOf: url),
               let entity = try? JSONCoding.decoder.decode(EntityInput.self, from: data) {
                drained.append(entity)
            }
        }
        return drained
    }

    private func files() -> [URL] {
        let contents = try? FileManager.default.contentsOfDirectory(
            at: directory, includingPropertiesForKeys: [.isRegularFileKey], options: [.skipsHiddenFiles])
        return (contents ?? [])
            .filter { $0.pathExtension == "json" }
            .sorted { $0.lastPathComponent < $1.lastPathComponent }
    }
}
