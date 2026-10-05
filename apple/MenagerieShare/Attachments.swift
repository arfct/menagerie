import MenagerieKit
import UIKit
import UniformTypeIdentifiers

/// What the share sheet handed over, reduced to the one thing to resolve or
/// the files to upload.
enum SharedContent {
    /// A Safari page, with what the preprocessing script read from it.
    case page(url: URL, title: String?, jsonld: String?)
    case url(URL)
    case text(String)
    /// Images and files, already shaped for createEntity.
    case files([EntityInput])
    case nothing

    static func load(from items: [NSExtensionItem]) async -> SharedContent {
        let providers = items.flatMap { $0.attachments ?? [] }
        if let page = await loadPage(providers) { return page }
        if let url = await loadURL(providers) { return .url(url) }
        let files = await loadFiles(providers)
        if !files.isEmpty { return .files(files) }
        if let text = await loadText(providers) { return .text(text) }
        return .nothing
    }

    private static func loadPage(_ providers: [NSItemProvider]) async -> SharedContent? {
        for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.propertyList.identifier) {
            guard let plist = await provider.item(UTType.propertyList) as? [String: Any],
                  let results = plist[NSExtensionJavaScriptPreprocessingResultsKey] as? [String: Any],
                  let href = results["url"] as? String, let url = URL(string: href) else { continue }
            let title = (results["title"] as? String).flatMap { $0.isEmpty ? nil : $0 }
            return .page(url: url, title: title, jsonld: firstObject(in: results["jsonld"] as? [String] ?? []))
        }
        return nil
    }

    private static func loadURL(_ providers: [NSItemProvider]) async -> URL? {
        for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.url.identifier)
            && !provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
            if let url = await provider.item(UTType.url) as? URL, url.scheme?.hasPrefix("http") == true { return url }
        }
        return nil
    }

    private static func loadText(_ providers: [NSItemProvider]) async -> String? {
        for provider in providers where provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
            if let text = await provider.item(UTType.plainText) as? String {
                let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
                if !trimmed.isEmpty { return trimmed }
            }
        }
        return nil
    }

    private static func loadFiles(_ providers: [NSItemProvider]) async -> [EntityInput] {
        var files: [EntityInput] = []
        for provider in providers {
            if provider.hasItemConformingToTypeIdentifier(UTType.image.identifier) {
                if let input = await loadImage(provider) { files.append(input) }
            } else if provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
                if let input = await loadFile(provider) { files.append(input) }
            }
        }
        return files
    }

    /// The raw bytes when the provider has them, so nothing is re-encoded;
    /// otherwise JPEG from the UIImage.
    private static func loadImage(_ provider: NSItemProvider) async -> EntityInput? {
        let type = provider.registeredTypeIdentifiers.compactMap(UTType.init).first { $0.conforms(to: .image) } ?? .jpeg
        let name = provider.suggestedName
        if let data = await provider.data(type) {
            return EntityInput(mediaType: type.preferredMIMEType ?? "image/jpeg", bytesBase64: data.base64EncodedString(), title: name)
        }
        let item = await provider.item(UTType.image)
        if let url = item as? URL, let data = try? Data(contentsOf: url) {
            let mime = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "image/jpeg"
            return EntityInput(mediaType: mime, bytesBase64: data.base64EncodedString(), title: name ?? url.deletingPathExtension().lastPathComponent)
        }
        if let image = item as? UIImage, let data = image.jpegData(compressionQuality: 0.9) {
            return EntityInput(mediaType: "image/jpeg", bytesBase64: data.base64EncodedString(), title: name)
        }
        return nil
    }

    private static func loadFile(_ provider: NSItemProvider) async -> EntityInput? {
        guard let url = await provider.item(UTType.fileURL) as? URL else { return nil }
        let reachable = url.startAccessingSecurityScopedResource()
        defer { if reachable { url.stopAccessingSecurityScopedResource() } }
        guard let data = try? Data(contentsOf: url) else { return nil }
        let type = UTType(filenameExtension: url.pathExtension) ?? .data
        let title = url.deletingPathExtension().lastPathComponent
        if type.conforms(to: .text), let text = String(data: data, encoding: .utf8) {
            return EntityInput(mediaType: type.preferredMIMEType ?? "text/plain", body: text, title: title)
        }
        return EntityInput(mediaType: type.preferredMIMEType ?? "application/octet-stream", bytesBase64: data.base64EncodedString(), title: title)
    }

    /// The server parses hint.body as one JSON object, so of the page's
    /// JSON-LD blocks this picks the first that is one, unwrapping a
    /// one-element array or a @graph.
    static func firstObject(in blocks: [String]) -> String? {
        for block in blocks {
            guard let parsed = try? JSONSerialization.jsonObject(with: Data(block.utf8)) else { continue }
            var object = parsed as? [String: Any]
            if object == nil, let array = parsed as? [Any] { object = array.first as? [String: Any] }
            if let graph = object?["@graph"] as? [Any], object?["@type"] == nil { object = graph.first as? [String: Any] }
            guard let object, let data = try? JSONSerialization.data(withJSONObject: object) else { continue }
            return String(decoding: data, as: UTF8.self)
        }
        return nil
    }
}

private extension NSItemProvider {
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

/// What the sheet calls a media type.
func typeLabel(_ mediaType: String, subtype: String?) -> String {
    switch mediaType {
    case "application/ld+json": return subtype ?? "Thing"
    case "text/uri-list": return "Link"
    case "text/markdown", "text/plain": return "Note"
    default:
        if mediaType.hasPrefix("image/") { return "Photo" }
        return mediaType
    }
}
