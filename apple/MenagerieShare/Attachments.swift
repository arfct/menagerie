import MenagerieKit
import UIKit
import UniformTypeIdentifiers

/// Everything the share sheet handed over: the bridge payload for the page,
/// and the files the bridge has no slot for.
struct SharedAttachments: Sendable {
    static let maxImages = 10
    static let maxImageBytes = 20 * 1024 * 1024

    var payload = SharePayload()
    /// Binary files other than images (a PDF, an archive). The page takes
    /// images and text files inline; these go through the App Group inbox.
    var leftovers: [EntityInput] = []

    static func load(from items: [NSExtensionItem]) async -> SharedAttachments {
        var attachments = SharedAttachments()
        for provider in items.flatMap({ $0.attachments ?? [] }) {
            await attachments.add(provider)
        }
        // Some apps share a link as text alone; a lone link is a link.
        if attachments.payload.url == nil, let text = attachments.payload.text, let url = webURL(text) {
            attachments.payload.url = url.absoluteString
        }
        // Apps often share the link as text as well; the page wants it once.
        if attachments.payload.text == attachments.payload.url { attachments.payload.text = nil }
        // A link with nothing of its page (from Messages, Mail, most apps) gets its page read on the phone.
        await LinkPage.fill(&attachments.payload)
        return attachments
    }

    /// Everything as `EntityInput`s, for the inbox when the page cannot be
    /// reached.
    var inboxInputs: [EntityInput] {
        payload.images.map { EntityInput(mediaType: $0.mediaType, bytesBase64: $0.base64, title: Self.stem($0.name)) }
            + payload.files.map { EntityInput(mediaType: $0.mediaType, body: $0.text, title: Self.stem($0.name)) }
            + leftovers
    }

    // One provider can register several types (an image is also a file URL),
    // so the order here decides which reading wins.
    private mutating func add(_ provider: NSItemProvider) async {
        if provider.conforms(to: .propertyList) {
            await addPage(provider)
        } else if provider.conforms(to: .image) {
            await addImage(provider)
        } else if provider.conforms(to: .fileURL) {
            await addFile(provider)
        } else if provider.conforms(to: .url) {
            await addURL(provider)
        } else if provider.conforms(to: .plainText) {
            await addText(provider)
        }
    }

    /// A Safari page, with what `ExtensionPreprocessing.js` read from it.
    private mutating func addPage(_ provider: NSItemProvider) async {
        guard let plist = await provider.item(.propertyList) as? [String: Any],
              let results = plist[NSExtensionJavaScriptPreprocessingResultsKey] as? [String: Any] else { return }
        if let href = results["url"] as? String, !href.isEmpty { payload.url = href }
        if let title = results["title"] as? String, !title.isEmpty { payload.title = title }
        payload.jsonld += results["jsonld"] as? [String] ?? []
        for (property, content) in results["og"] as? [String: String] ?? [:] where payload.og[property] == nil {
            payload.og[property] = content
        }
    }

    private mutating func addURL(_ provider: NSItemProvider) async {
        guard payload.url == nil, let url = await provider.item(.url) as? URL,
              url.scheme?.hasPrefix("http") == true else { return }
        payload.url = url.absoluteString
    }

    private mutating func addText(_ provider: NSItemProvider) async {
        guard payload.text == nil else { return }
        let item = await provider.item(.plainText)
        let text = (item as? String) ?? (item as? Data).flatMap { String(data: $0, encoding: .utf8) }
        let trimmed = text?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if !trimmed.isEmpty { payload.text = trimmed }
    }

    /// The raw bytes when the provider has them, so nothing is re-encoded;
    /// otherwise JPEG from the UIImage.
    private mutating func addImage(_ provider: NSItemProvider) async {
        guard payload.images.count < Self.maxImages else { return }
        let type = provider.registeredTypeIdentifiers.compactMap(UTType.init).first { $0.conforms(to: .image) } ?? .jpeg
        var name = provider.suggestedName
        var loaded: (data: Data, type: UTType)?
        if let data = await provider.data(type) {
            loaded = (data, type)
        } else {
            let item = await provider.item(.image)
            if let url = item as? URL, let data = try? Data(contentsOf: url) {
                loaded = (data, UTType(filenameExtension: url.pathExtension) ?? type)
                name = name ?? url.deletingPathExtension().lastPathComponent
            } else if let image = item as? UIImage, let data = image.jpegData(compressionQuality: 0.9) {
                loaded = (data, .jpeg)
            }
        }
        guard let loaded, loaded.data.count <= Self.maxImageBytes else { return }
        payload.images.append(.init(
            name: Self.fileName(name ?? "image-\(payload.images.count + 1)", loaded.type),
            mediaType: loaded.type.preferredMIMEType ?? "image/jpeg",
            base64: loaded.data.base64EncodedString()))
    }

    private mutating func addFile(_ provider: NSItemProvider) async {
        guard let url = await provider.item(.fileURL) as? URL else { return }
        let reachable = url.startAccessingSecurityScopedResource()
        defer { if reachable { url.stopAccessingSecurityScopedResource() } }
        guard let data = try? Data(contentsOf: url) else { return }
        let type = UTType(filenameExtension: url.pathExtension) ?? .data
        if type.conforms(to: .text), let text = String(data: data, encoding: .utf8) {
            payload.files.append(.init(name: url.lastPathComponent, mediaType: type.preferredMIMEType ?? "text/plain", text: text))
        } else {
            leftovers.append(EntityInput(mediaType: type.preferredMIMEType ?? "application/octet-stream",
                                         bytesBase64: data.base64EncodedString(), title: Self.stem(url.lastPathComponent)))
        }
    }

    /// The text as an http or https URL when it is one and nothing else.
    private static func webURL(_ text: String) -> URL? {
        guard !text.contains(where: \.isWhitespace), let url = URL(string: text),
              url.scheme == "http" || url.scheme == "https", url.host?.isEmpty == false else { return nil }
        return url
    }

    private static func fileName(_ name: String, _ type: UTType) -> String {
        guard (name as NSString).pathExtension.isEmpty, let ext = type.preferredFilenameExtension else { return name }
        return "\(name).\(ext)"
    }

    private static func stem(_ name: String) -> String {
        (name as NSString).deletingPathExtension
    }
}

private extension NSItemProvider {
    func conforms(to type: UTType) -> Bool {
        hasItemConformingToTypeIdentifier(type.identifier)
    }

    func item(_ type: UTType) async -> Any? {
        await withCheckedContinuation { continuation in
            loadItem(forTypeIdentifier: type.identifier) { item, _ in continuation.resume(returning: item) }
        }
    }

    func data(_ type: UTType) async -> Data? {
        await withCheckedContinuation { continuation in
            loadDataRepresentation(forTypeIdentifier: type.identifier) { data, _ in continuation.resume(returning: data) }
        }
    }
}
