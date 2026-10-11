import MenagerieKit
import UIKit
import WebKit

/// The share sheet is the website's Add flow (plans/16): a web view of
/// `/share` that receives what was shared over the `menagerie` bridge and
/// tells this host when to dismiss. Nothing here draws a list or calls the
/// API; a change to saving reaches the sheet with a deploy.
final class ShareViewController: UIViewController {
    private let session = AuthSession()
    private let spinner = UIActivityIndicatorView(style: .medium)
    private lazy var webView = makeWebView()

    private lazy var attachments = Task { [items = inputItems] in
        await SharedAttachments.load(from: items)
    }

    private lazy var payload = Task { [session, attachments] in
        var payload = await attachments.value.payload
        payload.token = try? await session.accessToken()
        return payload
    }

    private var inputItems: [NSExtensionItem] {
        (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        preferredContentSize = CGSize(width: 390, height: 560)
        view.backgroundColor = .systemBackground
        layout()
        // Starts collecting attachments and the token while the page loads.
        _ = payload
        Task { await keepLeftovers() }
        webView.load(URLRequest(url: Menagerie.origin.appendingPathComponent("share")))
    }

    // MARK: - Bridge

    fileprivate func handle(_ message: PageMessage) {
        switch message {
        case .ready:
            spinner.stopAnimating()
            send()
        case .signin:
            open(URL(string: "\(Menagerie.scheme)://signin")!)
        case .done:
            extensionContext?.completeRequest(returningItems: nil)
        case .open(let url):
            open(url)
        case .browse(let url):
            // The page, over the sheet; Done comes back to it.
            let browser = UINavigationController(rootViewController: BrowseViewController(url: url))
            browser.modalPresentationStyle = .pageSheet
            present(browser, animated: true)
        case .cancel:
            extensionContext?.cancelRequest(withError: CocoaError(.userCancelled))
        case .error(let text):
            show(notice: text)
        }
    }

    private func send() {
        Task {
            guard let script = try? await payload.value.receiveScript() else { return }
            deliver(script)
        }
    }

    /// The completion form, not the async one: that traps when the script
    /// yields undefined, which receive() does.
    private func deliver(_ script: String) {
        webView.evaluateJavaScript(script) { _, _ in }
    }

    /// `open` is unreliable from a share extension and may take the sheet
    /// down, so the request completes either way.
    private func open(_ url: URL) {
        extensionContext?.open(url) { [weak self] _ in
            self?.extensionContext?.completeRequest(returningItems: nil)
        }
    }

    // MARK: - Inbox

    /// Files the bridge cannot carry go to the inbox right away, as they
    /// always have; when they are all that was shared, the page has nothing
    /// to show.
    private func keepLeftovers() async {
        let attachments = await attachments.value
        guard !attachments.leftovers.isEmpty else { return }
        let kept = keep(attachments.leftovers)
        if !attachments.payload.hasContent {
            show(notice: kept > 0 ? Self.keptMessage(kept) : "Could not keep those files.")
        }
    }

    private func keep(_ inputs: [EntityInput]) -> Int {
        guard let inbox = SharedInbox.shared() else { return 0 }
        return inputs.filter { (try? inbox.write($0)) != nil }.count
    }

    private static func keptMessage(_ count: Int) -> String {
        "Kept \(count == 1 ? "1 file" : "\(count) files"). Menagerie will finish saving when you open it."
    }

    // MARK: - Notices

    private func failedToLoad(_ error: Error) {
        let nsError = error as NSError
        // Our own policy cancellations arrive here too: as a plain cancel, or
        // as WebKit's "interrupted by policy change", code 102 in the legacy
        // domain, which has no Swift constant.
        if nsError.domain == NSURLErrorDomain, nsError.code == NSURLErrorCancelled { return }
        if nsError.domain == "WebKitErrorDomain", nsError.code == 102 { return }
        Task {
            let kept = keep(await attachments.value.inboxInputs)
            show(notice: kept > 0 ? "Menagerie needs a connection. \(Self.keptMessage(kept))" : "Menagerie needs a connection.")
        }
    }

    private func show(notice message: String) {
        spinner.stopAnimating()
        let notice = NoticeView(message: message) { [weak self] in
            self?.extensionContext?.completeRequest(returningItems: nil)
        }
        notice.frame = view.bounds
        notice.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(notice)
    }

    // MARK: - Views

    private func makeWebView() -> WKWebView {
        let configuration = WKWebViewConfiguration()
        // The default store keeps the session cookie the page sets, so the
        // next share skips the token exchange.
        configuration.websiteDataStore = .default()
        configuration.userContentController.add(BridgeRelay(self), name: "menagerie")
        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = .systemBackground
        return webView
    }

    private func layout() {
        webView.frame = view.bounds
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(webView)

        spinner.hidesWhenStopped = true
        spinner.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(spinner)
        NSLayoutConstraint.activate([
            spinner.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            spinner.centerYAnchor.constraint(equalTo: view.centerYAnchor),
        ])
        spinner.startAnimating()
    }
}

// MARK: - Navigation

extension ShareViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.cancel) }
        let isSubframe = navigationAction.targetFrame.map { !$0.isMainFrame } ?? false
        if isSubframe || (navigationAction.targetFrame != nil && isOwnOrigin(url)) {
            return decisionHandler(.allow)
        }
        // The token only ever reaches the product's origin; anything else,
        // including a new window, belongs to the browser or the app.
        open(url)
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if navigationResponse.isForMainFrame, let http = navigationResponse.response as? HTTPURLResponse,
           !(200..<300).contains(http.statusCode) {
            show(notice: "Menagerie could not open the share page.")
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        spinner.stopAnimating()
        // `ready` may have been posted before the handler could hear it; the
        // page buffers, so a second delivery is harmless.
        send()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        failedToLoad(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        failedToLoad(error)
    }

    private func isOwnOrigin(_ url: URL) -> Bool {
        let origin = Menagerie.origin
        return url.scheme == "about"
            || (url.scheme == origin.scheme && url.host == origin.host && url.port == origin.port)
    }
}

/// The user content controller retains its handlers, so this stands between
/// it and the controller to break the cycle.
private final class BridgeRelay: NSObject, WKScriptMessageHandler {
    private weak var controller: ShareViewController?

    init(_ controller: ShareViewController) {
        self.controller = controller
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let message = PageMessage(body: message.body) else { return }
        controller?.handle(message)
    }
}
