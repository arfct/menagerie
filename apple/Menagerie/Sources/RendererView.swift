import MenagerieKit
import SwiftUI
import WebKit

// A type's web renderer, on the render origin's frame page. The contract,
// and what an app must refuse, are in renderers/src/README.md, "In an app's
// web view": things drawn here can run their own code, so this web view gets
// no token, no cookies, and none of the share sheet's bridge.

struct RendererView: View {
    let entity: Entity
    let content: String
    let origin: URL
    @Environment(AppModel.self) private var model
    @Environment(\.colorScheme) private var scheme
    @Environment(\.displayScale) private var scale
    @State private var height: CGFloat = 0
    @State private var failed = false
    @State private var awake = false
    @State private var holder = UUID()

    /// Documents fill the box they are given, so they get one instead of naming their height.
    private var fixedHeight: CGFloat? {
        ["text/html", "application/vnd.menagerie+json", "application/geo+json", "application/gpx+xml"].contains(entity.mediaType) ? 480 : nil
    }

    var body: some View {
        if failed {
            VStack(alignment: .leading, spacing: 10) {
                if let summary = entity.summary { Text(summary) }
                Text("The rest of this needs a connection.").font(.footnote).foregroundStyle(Theme.quiet)
                Link("Open on the website", destination: Menagerie.entityURL(entity.id)).foregroundStyle(.tint)
            }
        } else {
            ZStack(alignment: .top) {
                let loading = height == 0 && fixedHeight == nil
                let held = loading ? drawn : nil
                if let held {
                    Image(uiImage: held).resizable().aspectRatio(1, contentMode: .fit)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .accessibilityHidden(true)
                }
                RendererWebView(params: params, origin: origin, height: $height, failed: $failed, awake: $awake)
                    .frame(height: fixedHeight ?? max(height, 80))
                    .overlay { if loading && held == nil { ProgressView() } }
            }
            .onAppear { ScreenAwake.set(awake, for: holder) }
            .onChange(of: awake) { ScreenAwake.set(awake, for: holder) }
            .onDisappear { ScreenAwake.set(false, for: holder) }
        }
    }

    /// The picture its tile showed, so an opened thing isn't blank while its page loads.
    private var drawn: UIImage? {
        let thumbnails = model.browse.thumbnails
        return thumbnails.key(for: entity, in: model.browse.catalog, dark: scheme == .dark, scale: scale).flatMap(thumbnails.held)
    }

    private var params: [String: Any] {
        var params: [String: Any] = [
            "media_type": entity.mediaType, "body": content, "mode": "one", "display": "inline",
            "theme": scheme == .dark ? "dark" : "light",
            "tokens": scheme == .dark ? DesignTokens.dark : DesignTokens.light,
        ]
        params["subtype"] = entity.subtype
        params["title"] = entity.title
        params["preview"] = entity.previewUrl
        return params
    }
}

/// Keeps the screen on while a drawing that asked for it is showing (a recipe being cooked from, plans/27).
@MainActor
private enum ScreenAwake {
    private static var holders: Set<UUID> = []

    static func set(_ on: Bool, for holder: UUID) {
        if on { holders.insert(holder) } else { holders.remove(holder) }
        UIApplication.shared.isIdleTimerDisabled = !holders.isEmpty
    }
}

private struct RendererWebView: UIViewRepresentable {
    static let handler = "menagerieRender"

    let params: [String: Any]
    let origin: URL
    @Binding var height: CGFloat
    @Binding var failed: Bool
    @Binding var awake: Bool

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        configuration.userContentController.add(Relay(context.coordinator), name: Self.handler)
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.backgroundColor = .clear
        view.scrollView.isScrollEnabled = false
        context.coordinator.webView = view
        context.coordinator.sentTheme = params["theme"] as? String
        view.load(URLRequest(url: origin.appendingPathComponent("/")))
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        let coordinator = context.coordinator
        coordinator.parent = self
        let theme = params["theme"] as? String
        if coordinator.ready, coordinator.sentTheme != theme { coordinator.send() }
    }

    static func dismantleUIView(_ view: WKWebView, coordinator: Coordinator) {
        view.configuration.userContentController.removeScriptMessageHandler(forName: handler)
    }

    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        var parent: RendererWebView
        weak var webView: WKWebView?
        var ready = false
        var sentTheme: String?

        init(_ parent: RendererWebView) { self.parent = parent }

        func send() {
            guard let data = try? JSONSerialization.data(withJSONObject: parent.params),
                  let json = String(data: data, encoding: .utf8) else { return }
            sentTheme = parent.params["theme"] as? String
            webView?.evaluateJavaScript("window.menagerie.receive(\(json))") { _, _ in }
        }

        func received(_ message: WKScriptMessage) {
            // Every frame can see the handler, a hostile document's too: only the page itself is heard.
            let from = message.frameInfo.securityOrigin
            guard message.frameInfo.isMainFrame, from.protocol == parent.origin.scheme, from.host == parent.origin.host,
                  from.port == parent.origin.port ?? 0, let body = message.body as? [String: Any] else { return }
            if body["ready"] as? Bool == true {
                ready = true
                send()
            }
            if let size = (body["resize"] as? NSNumber)?.doubleValue, size.isFinite, size > 0 {
                parent.height = min(size, 20_000)
            }
            if body["awake"] as? Bool == true { parent.awake = true }
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { return decisionHandler(.cancel) }
            if let frame = action.targetFrame, !frame.isMainFrame { return decisionHandler(.allow) }
            let isPage = url.scheme == parent.origin.scheme && url.host == parent.origin.host
                && url.port == parent.origin.port && (url.path.isEmpty || url.path == "/")
            if action.targetFrame != nil, isPage, action.navigationType != .linkActivated { return decisionHandler(.allow) }
            decisionHandler(.cancel)
            if action.navigationType == .linkActivated, ["http", "https"].contains(url.scheme) { UIApplication.shared.open(url) }
        }

        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                     for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { nil }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            let error = error as NSError
            // Our own refusals above arrive here too.
            if error.code == NSURLErrorCancelled || (error.domain == "WebKitErrorDomain" && error.code == 102) { return }
            parent.failed = true
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { parent.failed = true }
    }

    /// The content controller keeps its handlers alive; this breaks the cycle.
    private final class Relay: NSObject, WKScriptMessageHandler {
        weak var coordinator: Coordinator?
        init(_ coordinator: Coordinator) { self.coordinator = coordinator }
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            coordinator?.received(message)
        }
    }
}
