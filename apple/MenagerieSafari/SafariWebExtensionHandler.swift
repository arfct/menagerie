import MenagerieKit
import SafariServices

/// The native side of the Safari web extension. The extension's JS cannot
/// complete OAuth on iOS, so it asks here for the app's token and, failing
/// that, for the app to sign in.
///
/// Messages: `{name: "getToken"}` answers `{token}` or `{token: null, error}`;
/// `{name: "signIn"}` answers `{url}` after trying to open the app.
final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        let item = context.inputItems.first as? NSExtensionItem
        let message = item?.userInfo?[SFExtensionMessageKey] as? [String: Any]
        let name = (message?["name"] as? String) ?? (message?["type"] as? String) ?? ""
        Task {
            let reply = await handle(name, context: context)
            let response = NSExtensionItem()
            response.userInfo = [SFExtensionMessageKey: reply]
            context.completeRequest(returningItems: [response])
        }
    }

    private func handle(_ name: String, context: NSExtensionContext) async -> [String: Any] {
        switch name {
        case "getToken":
            do {
                return ["token": try await AuthSession().accessToken()]
            } catch {
                return ["token": NSNull(), "error": (error as? APIError) == .signedOut ? "signed_out" : error.localizedDescription]
            }
        case "signIn":
            let url = URL(string: "\(Menagerie.scheme)://signin")!
            let opened = await withCheckedContinuation { continuation in
                context.open(url) { continuation.resume(returning: $0) }
            }
            return ["url": url.absoluteString, "opened": opened]
        default:
            return ["error": "unknown message: \(name)"]
        }
    }
}
