import Foundation
import LinkPresentation
import MenagerieKit

/// The page behind a bare link. Safari hands the sheet what it read of the
/// page (`ExtensionPreprocessing.js`); Messages, Mail, and most other apps
/// hand over only the URL, and the server's own fetch is often walled off.
/// So the phone reads the page itself, from the person's own connection, and
/// sends what it found the same way Safari's script does.
enum LinkPage {
    /// How long the sheet waits on the phone's read, then on Apple's preview.
    static let readTimeout: TimeInterval = 4
    static let previewTimeout: TimeInterval = 3

    static func fill(_ payload: inout SharePayload) async {
        // A host that read the page already (Safari) sent a title or its tags.
        guard let string = payload.url, let url = URL(string: string),
              payload.title == nil, payload.jsonld.isEmpty, payload.og.isEmpty else { return }
        let page = await PageReader.read(url, transport: .pages(timeout: readTimeout))
        if let page {
            // A shortened link saves as where it leads.
            payload.url = page.url.absoluteString
            payload.title = page.title
            payload.description = page.description
            payload.og = page.meta
            payload.jsonld = page.jsonld
            if page.isEnough { return }
        }
        // A thin page (an app's shell titled "Instagram") or a wall. Apple's
        // link preview, the one Messages draws, has its own ways in, and its
        // title is the one the person saw in the conversation.
        guard let preview = await preview(of: url) else { return }
        let landed = preview.url ?? url
        // A preview that landed on another site (a consent page) describes that site, not the link.
        guard PageReader.follows(from: url, to: landed) else { return }
        if page == nil { payload.url = landed.absoluteString }
        if let title = preview.title, !title.isEmpty, !PageReader.isWalled(title) { payload.title = title }
    }

    @MainActor
    private static func preview(of url: URL) async -> (title: String?, url: URL?)? {
        let provider = LPMetadataProvider()
        provider.timeout = previewTimeout
        // The title is all the sheet uses; the image and icon would only cost time.
        provider.shouldFetchSubresources = false
        guard let metadata = try? await provider.startFetchingMetadata(for: url) else { return nil }
        return (metadata.title, metadata.url)
    }
}
