import UIKit
import WebKit

/// A page shown inside the share sheet (plans/41): the site the person is
/// sharing, to browse before they finish. It has its own web view and a
/// data store that keeps nothing, apart from the sheet's, so Menagerie's
/// session and token never reach the site, and the site never reaches the
/// bridge. Done goes back to the sheet; the share button opens it in Safari.
final class BrowseViewController: UIViewController, WKNavigationDelegate {
    private let start: URL
    private lazy var webView: WKWebView = {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.navigationDelegate = self
        view.allowsBackForwardNavigationGestures = true
        return view
    }()
    private let progress = UIProgressView(progressViewStyle: .bar)
    private var observers: [NSKeyValueObservation] = []

    init(url: URL) {
        start = url
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        webView.frame = view.bounds
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(webView)
        progress.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(progress)
        NSLayoutConstraint.activate([
            progress.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            progress.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            progress.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
        ])
        navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .done, primaryAction: UIAction { [weak self] _ in
            self?.dismiss(animated: true)
        })
        navigationItem.rightBarButtonItem = UIBarButtonItem(image: UIImage(systemName: "safari"), primaryAction: UIAction { [weak self] _ in
            guard let self else { return }
            self.extensionContext?.open(self.webView.url ?? self.start)
        })
        navigationItem.rightBarButtonItem?.accessibilityLabel = "Open in Safari"
        observers = [
            webView.observe(\.title) { [weak self] view, _ in self?.title = view.title },
            webView.observe(\.estimatedProgress) { [weak self] view, _ in
                self?.progress.setProgress(Float(view.estimatedProgress), animated: true)
                self?.progress.isHidden = view.estimatedProgress >= 1
            },
        ]
        title = start.host
        webView.load(URLRequest(url: start))
    }

    /// Web pages only: anything else (a mail link, an app's scheme) is handed to the system.
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.cancel) }
        if url.scheme == "http" || url.scheme == "https" || url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" {
            // A link that asks for a new window opens here instead.
            if navigationAction.targetFrame == nil { webView.load(navigationAction.request) }
            return decisionHandler(navigationAction.targetFrame == nil ? .cancel : .allow)
        }
        extensionContext?.open(url)
        decisionHandler(.cancel)
    }

    /// Whether a URL may be shown here: http or https.
    static func browsable(_ url: URL) -> Bool {
        url.scheme == "http" || url.scheme == "https"
    }
}
