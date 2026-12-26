import ImageIO
import MenagerieKit
import OSLog
import SwiftUI
import WebKit

// Pictures for things that have none (plans/76, Drawn pictures). One hidden
// web view loads the render page once and draws them in turn, in the page's
// batch mode (renderers/src/README.md, "Many previews from one page"); the
// pictures are kept on disk.

private let log = Logger(subsystem: "com.artifact.menagerie", category: "thumbnails")

@MainActor @Observable
final class Thumbnailer {
    /// The box a preview is drawn in, in points: about a grid tile. Rows and covers scale it down.
    static let side = 180

    /// Goes up when the page can be asked again, so tiles showing icons ask.
    private(set) var round = 0
    private var versions: [String: String] = [:]

    @ObservationIgnored private let cache: ThumbnailCache
    @ObservationIgnored private let memory = NSCache<NSString, UIImage>()
    @ObservationIgnored private var queue = ThumbnailQueue()
    @ObservationIgnored private var jobs: [ThumbnailKey: [String: Any]] = [:]
    @ObservationIgnored private var waiters: [ThumbnailKey: [UUID: CheckedContinuation<UIImage?, Never>]] = [:]
    /// Not asked for again until the app starts again or something in the key changes.
    @ObservationIgnored private var failed: Set<ThumbnailKey> = []
    /// Being drawn when the page's process went away; a second time fails it.
    @ObservationIgnored private var lost: Set<ThumbnailKey> = []
    /// Pages lost in a row.
    @ObservationIgnored private var losses = 0
    /// The render origin, once it has said this session that it has the batch mode.
    @ObservationIgnored private var origin: URL?
    @ObservationIgnored private var page: ThumbnailPage?
    @ObservationIgnored private var drawing: Task<Void, Never>?
    @ObservationIgnored private var paused = false
    /// Goes up when the account's pictures are cleared.
    @ObservationIgnored private var account = 0

    /// The longest text sent to the page, in bytes; a preview shows the start of a thing.
    private static let longest = 1 << 20
    /// Reads a thing's text when its record came without it.
    @ObservationIgnored private let read: @Sendable (_ id: String) async throws -> String

    init(cache: ThumbnailCache = .standard(), read: @escaping @Sendable (_ id: String) async throws -> String) {
        self.cache = cache
        self.read = read
        memory.totalCostLimit = 48 << 20
        let center = NotificationCenter.default
        center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.pause() }
        }
        center.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.resume() }
        }
    }

    // MARK: - The render origin

    /// Finds the pictures on disk, with no connection needed.
    func open() async {
        if versions.isEmpty { versions = await cache.versions }
    }

    /// Reads the scripts' versions. A render origin from before batch mode has none, and is never asked to draw.
    func refresh(_ registry: RendererRegistry?) async {
        guard let origin = registry.flatMap({ URL(string: $0.origin) }) else { return }
        let account = account
        var request = URLRequest(url: origin.appendingPathComponent("renderers.json"), cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.httpShouldHandleCookies = false
        guard let (data, response) = try? await URLSession.shared.data(for: request), (response as? HTTPURLResponse)?.statusCode == 200,
              let fresh = (try? JSONDecoder().decode(RendererVersions.self, from: data))?.versions, !fresh.isEmpty,
              account == self.account else { return }
        if fresh != versions {
            versions = fresh
            await cache.store(versions: fresh)
        }
        if self.origin != origin {
            self.origin = origin
            losses = 0
            round += 1
        }
    }

    // MARK: - Pictures

    /// What a thing's picture is kept under, or nil when it isn't one the app draws.
    func key(for entity: Entity, in catalog: TypeCatalog, dark: Bool, scale: CGFloat) -> ThumbnailKey? {
        guard let script = catalog.previewScript(of: entity), let version = versions[script] else { return nil }
        return ThumbnailKey(entity: entity, script: script, version: version, pixels: Self.side * Int(scale), dark: dark)
    }

    func held(_ key: ThumbnailKey) -> UIImage? { memory.object(forKey: key.name as NSString) }

    /// The picture from memory, disk, or the page. Cancelling gives up its place in the queue.
    func picture(_ key: ThumbnailKey, of entity: Entity, dark: Bool) async -> UIImage? {
        if let held = held(key) { return held }
        let account = account
        let start = ContinuousClock.now
        if let data = await cache.data(for: key), let image = await Self.decode(data) {
            guard account == self.account else { return nil }
            hold(image, for: key)
            log.info("cache \(entity.subtype ?? entity.mediaType, privacy: .public) \((ContinuousClock.now - start).milliseconds, privacy: .public) ms")
            return image
        }
        guard !Task.isCancelled, account == self.account, origin != nil, !failed.contains(key) else { return nil }
        var whole = entity
        // Read before it joins the queue, so a slow answer holds up nothing else.
        if whole.body == nil { whole.body = try? await read(entity.id) }
        guard !Task.isCancelled, account == self.account, origin != nil,
              let params = Self.params(whole, dark: dark) else { return nil }
        let id = UUID()
        return await withTaskCancellationHandler {
            await withCheckedContinuation { continuation in
                if Task.isCancelled { return continuation.resume(returning: nil) }
                jobs[key] = params
                waiters[key, default: [:]][id] = continuation
                queue.show(key)
                startDrawing()
            }
        } onCancel: {
            Task { @MainActor in self.leave(key, id) }
        }
    }

    /// Draws the rest of a collection while nothing on screen waits.
    func expect(_ entities: [Entity], in catalog: TypeCatalog, dark: Bool, scale: CGFloat) async {
        guard origin != nil else { return }
        let account = account
        var keys: [ThumbnailKey] = []
        for entity in entities where entity.body != nil {
            guard let key = key(for: entity, in: catalog, dark: dark, scale: scale), !failed.contains(key), !keys.contains(key),
                  await !cache.contains(key) else { continue }
            guard !Task.isCancelled, account == self.account else { return }
            guard let params = Self.params(entity, dark: dark) else { continue }
            jobs[key] = params
            keys.append(key)
        }
        guard account == self.account else { return }
        queue.expect(keys)
        startDrawing()
    }

    /// Stops drawing before clearing, so nothing of this account is written after.
    func clear() async {
        account += 1
        paused = true
        queue = ThumbnailQueue()
        drawing?.cancel()
        await drawing?.value
        closePage()
        refuseAll()
        memory.removeAllObjects()
        failed = []
        lost = []
        await cache.clear()
        // The versions are the render origin's, not the account's.
        if !versions.isEmpty { await cache.store(versions: versions) }
        paused = false
    }

    // MARK: - Drawing

    private static func params(_ entity: Entity, dark: Bool) -> [String: Any]? {
        guard let body = entity.body, body.utf8.count <= longest else { return nil }
        var params: [String: Any] = ["media_type": entity.mediaType, "body": body, "theme": dark ? "dark" : "light",
                                     "tokens": dark ? DesignTokens.dark : DesignTokens.light]
        params["subtype"] = entity.subtype
        return params
    }

    private func startDrawing() {
        guard drawing == nil, !paused, origin != nil else { return }
        drawing = Task {
            await drawAll()
            drawing = nil
            // One may have been asked for as the last was put away.
            if !paused, origin != nil, !queue.isEmpty { return startDrawing() }
            // The web view holds memory a finished list has no use for.
            let idle = page
            try? await Task.sleep(for: .seconds(20))
            if drawing == nil, page === idle { closePage() }
        }
    }

    private func drawAll() async {
        let start = ContinuousClock.now
        var count = 0
        while !paused, let origin, let key = queue.next() {
            guard let params = jobs[key] else { continue }
            let began = ContinuousClock.now
            do {
                let page = page ?? ThumbnailPage(origin: origin)
                self.page = page
                try await page.open()
                let opened = ContinuousClock.now
                let data = try await page.draw(params, side: Self.side)
                guard let image = await Self.decode(data) else { throw ThumbnailPage.Failure.refused }
                try Task.checkCancellation()
                hold(image, for: key)
                await cache.store(data, for: key)
                finish(key, image)
                losses = 0
                count += 1
                let kind = params["subtype"] as? String ?? params["media_type"] as? String ?? ""
                log.info("drew \(kind, privacy: .public) \((ContinuousClock.now - opened).milliseconds, privacy: .public) ms, page \((opened - began).milliseconds, privacy: .public) ms, \(data.count, privacy: .public) bytes")
            } catch is CancellationError {
                // The app went to the background: tiles still waiting keep their place.
                if let count = waiters[key]?.count { for _ in 0..<count { queue.show(key) } }
                return
            } catch ThumbnailPage.Failure.unavailable {
                log.info("the render page has no batch mode or can't be reached")
                return giveUp()
            } catch {
                log.info("not drawn: \(String(describing: error), privacy: .public)")
                let pageLost = error as? ThumbnailPage.Failure != .refused
                if error as? ThumbnailPage.Failure == .ended, lost.insert(key).inserted {
                    for _ in 0..<(waiters[key]?.count ?? 0) { queue.show(key) }
                } else {
                    failed.insert(key)
                    finish(key, nil)
                }
                if pageLost {
                    closePage()
                    losses += 1
                    if losses >= 3 { return giveUp() }
                }
            }
        }
        if count > 0 { log.info("batch of \(count, privacy: .public) in \((ContinuousClock.now - start).milliseconds, privacy: .public) ms") }
    }

    /// Until the next refresh, which asks the render origin again.
    private func giveUp() {
        origin = nil
        queue = ThumbnailQueue()
        closePage()
        refuseAll()
    }

    private func finish(_ key: ThumbnailKey, _ image: UIImage?) {
        queue.remove(key)
        jobs[key] = nil
        for waiter in waiters.removeValue(forKey: key)?.values ?? [:].values { waiter.resume(returning: image) }
    }

    private func refuseAll() {
        for key in Array(waiters.keys) { finish(key, nil) }
        jobs = [:]
    }

    private func leave(_ key: ThumbnailKey, _ id: UUID) {
        guard let waiter = waiters[key]?.removeValue(forKey: id) else { return }
        if waiters[key]?.isEmpty == true { waiters[key] = nil }
        queue.hide(key)
        waiter.resume(returning: nil)
    }

    private func pause() {
        paused = true
        drawing?.cancel()
        closePage()
    }

    private func resume() {
        paused = false
        startDrawing()
    }

    private func closePage() {
        page?.close()
        page = nil
    }

    private func hold(_ image: UIImage, for key: ThumbnailKey) {
        memory.setObject(image, forKey: key.name as NSString, cost: Int(image.size.width * image.size.height * image.scale * image.scale) * 4)
    }

    /// A PNG of a sensible size, decoded off the main thread; nil for anything else.
    private nonisolated static func decode(_ data: Data) async -> UIImage? {
        guard data.starts(with: [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
              let source = CGImageSourceCreateWithData(data as CFData, nil),
              let facts = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let width = facts[kCGImagePropertyPixelWidth] as? Int, let height = facts[kCGImagePropertyPixelHeight] as? Int,
              (16...2048).contains(width), (16...2048).contains(height),
              let image = CGImageSourceCreateImageAtIndex(source, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary) else { return nil }
        return UIImage(cgImage: image)
    }
}

private extension Duration {
    var milliseconds: Int { Int(self / .milliseconds(1)) }
}

/// The render page in batch mode. It gets the things to draw and nothing else: no token, no cookies.
@MainActor
private final class ThumbnailPage: NSObject, WKNavigationDelegate, WKUIDelegate {
    enum Failure: Error {
        /// No answer in batch mode: an older render origin, or no connection.
        case unavailable
        /// This thing can't be drawn; the page is well.
        case refused
        /// Nothing came back in time, so the page may be stuck.
        case timedOut
        /// The page's process ended.
        case ended
    }

    private static let handler = "menagerieRender"
    /// The batch mode this app speaks.
    private static let version = 1
    private static let largest = 8 << 20

    private let origin: URL
    private let view: WKWebView
    private var isOpen = false
    private var ended = false
    private var count = 0
    /// The answer being waited for: "" for the page itself, or a drawing's id.
    private var waiting: (id: String, answer: CheckedContinuation<Data?, Error>)?

    init(origin: URL) {
        self.origin = origin
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        view = WKWebView(frame: CGRect(x: 0, y: 0, width: Thumbnailer.side, height: Thumbnailer.side), configuration: configuration)
        super.init()
        configuration.userContentController.add(Relay(self), name: Self.handler)
        view.navigationDelegate = self
        view.uiDelegate = self
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.backgroundColor = .clear
        view.scrollView.contentInsetAdjustmentBehavior = .never
        // The system blurs what scrolls under a bar, and a snapshot would keep the blur.
        if #available(iOS 26, *) {
            let scroll = view.scrollView
            for edge in [scroll.topEdgeEffect, scroll.bottomEdgeEffect, scroll.leftEdgeEffect, scroll.rightEdgeEffect] { edge.isHidden = true }
        }
        view.isUserInteractionEnabled = false
        view.accessibilityElementsHidden = true
    }

    /// Loads the page the first time, and waits for it to answer in batch mode.
    func open() async throws {
        if ended { throw Failure.ended }
        if isOpen { return }
        // WebKit draws only what is in a window; this is under everything in it.
        let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
        guard let window = windows.first(where: \.isKeyWindow) ?? windows.first else { throw Failure.unavailable }
        // Clear of the status bar, for the same reason.
        view.frame.origin = CGPoint(x: window.safeAreaInsets.left, y: window.safeAreaInsets.top)
        window.insertSubview(view, at: 0)
        do {
            _ = try await answer("", within: .seconds(15)) { self.view.load(URLRequest(url: self.origin.appendingPathComponent("/"))) }
        } catch Failure.timedOut {
            throw Failure.unavailable
        }
        isOpen = true
    }

    /// One preview as a PNG.
    func draw(_ params: [String: Any], side: Int) async throws -> Data {
        count += 1
        let id = String(count)
        if let png = try await answer(id, within: .seconds(10), after: { self.send(["draw": id, "size": side, "params": params]) }) { return png }
        let shot = WKSnapshotConfiguration()
        shot.rect = CGRect(x: 0, y: 0, width: side, height: side)
        guard let png = try await view.takeSnapshot(configuration: shot).pngData() else { throw Failure.refused }
        return png
    }

    func close() {
        ended = true
        settle(waiting?.id, .failure(CancellationError()))
        view.stopLoading()
        view.configuration.userContentController.removeScriptMessageHandler(forName: Self.handler)
        view.removeFromSuperview()
    }

    private func answer(_ id: String, within limit: Duration, after ask: () -> Void) async throws -> Data? {
        let timer = Task {
            try await Task.sleep(for: limit)
            settle(id, .failure(Failure.timedOut))
        }
        defer { timer.cancel() }
        return try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { continuation in
                if Task.isCancelled || ended { return continuation.resume(throwing: CancellationError()) }
                waiting = (id, continuation)
                ask()
            }
        } onCancel: {
            Task { @MainActor in self.settle(id, .failure(CancellationError())) }
        }
    }

    /// Late answers, for a drawing given up on, find nobody waiting.
    private func settle(_ id: String?, _ result: Result<Data?, Error>) {
        guard let waiting, waiting.id == id else { return }
        self.waiting = nil
        waiting.answer.resume(with: result)
    }

    private func send(_ batch: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: ["batch": batch]), let json = String(data: data, encoding: .utf8) else { return }
        view.evaluateJavaScript("window.menagerie.receive(\(json))") { _, _ in }
    }

    fileprivate func received(_ message: WKScriptMessage) {
        let from = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, from.protocol == origin.scheme, from.host == origin.host,
              from.port == origin.port ?? 0, let body = message.body as? [String: Any] else { return }
        if body["ready"] as? Bool == true, !isOpen { send(["hello": true]) }
        guard let batch = body["batch"] as? [String: Any] else { return }
        if batch["ready"] as? Int == Self.version { settle("", .success(nil)) }
        if let id = batch["failed"] as? String, !id.isEmpty { settle(id, .failure(Failure.refused)) }
        if let id = batch["drawn"] as? String, !id.isEmpty {
            guard let png = batch["png"] else { return settle(id, .success(nil)) }
            guard let text = png as? String, text.utf8.count <= Self.largest, let data = Data(base64Encoded: text) else {
                return settle(id, .failure(Failure.refused))
            }
            settle(id, .success(data))
        }
    }

    // MARK: - WebKit

    /// The page itself, and nothing it links to or frames.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        let isPage = url?.scheme == origin.scheme && url?.host == origin.host && url?.port == origin.port
            && (url?.path.isEmpty == true || url?.path == "/")
        decisionHandler(isPage && action.targetFrame?.isMainFrame == true && !isOpen ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { nil }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        settle("", .failure(Failure.unavailable))
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        ended = true
        settle(waiting?.id, .failure(Failure.ended))
    }

    /// The content controller keeps its handlers alive; this breaks the cycle.
    private final class Relay: NSObject, WKScriptMessageHandler {
        weak var page: ThumbnailPage?
        init(_ page: ThumbnailPage) { self.page = page }
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) { page?.received(message) }
    }
}

/// A thing's drawn picture, or its type's icon until there is one.
struct DrawnPicture: View {
    @Environment(AppModel.self) private var model
    @Environment(\.colorScheme) private var scheme
    @Environment(\.displayScale) private var scale
    let entity: Entity
    let icon: String
    @State private var image: UIImage?

    private struct Ask: Equatable {
        let key: ThumbnailKey?
        let round: Int
    }

    var body: some View {
        let thumbnails = model.browse.thumbnails
        let key = thumbnails.key(for: entity, in: model.browse.catalog, dark: scheme == .dark, scale: scale)
        ZStack {
            if let shown = key.flatMap(thumbnails.held) ?? image {
                Image(uiImage: shown).resizable().aspectRatio(contentMode: .fill)
            } else {
                Image(systemName: icon).font(.title3).foregroundStyle(Theme.quiet)
            }
        }
        .task(id: Ask(key: key, round: thumbnails.round)) {
            guard let key else { image = nil; return }
            let found = await thumbnails.picture(key, of: entity, dark: scheme == .dark)
            // Scrolled away, or the theme changed: what is here stays until the next one.
            if !Task.isCancelled { image = found }
        }
    }
}
