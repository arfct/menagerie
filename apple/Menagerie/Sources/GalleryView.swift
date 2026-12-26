import MenagerieKit
import os
import SwiftUI
import WebKit

// The Gallery (plans/11, plans/76): the website's field of types, drawn by
// the render origin's bare gallery page in a web view, with everything around
// it native. Counts and the things themselves come from the library on the
// phone. Without the field there is the same list of types, which is also
// what VoiceOver gets.

struct GalleryView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    @Environment(\.accessibilitySwitchControlEnabled) private var switchControl
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage("galleryAsList") private var asList = false
    @State private var stage = GalleryStage.loading
    @State private var card: GalleryType?

    private var browse: BrowseModel { model.browse }
    private var page: GalleryPage? { browse.catalog.registry.flatMap { URL(string: $0.origin) }.map(GalleryPage.init) }
    private var listed: Bool { asList || voiceOver || switchControl }

    var body: some View {
        Group {
            if let page, !listed, stage != .unavailable {
                field(page)
            } else {
                TypesList(offline: !listed && !browse.syncing) { card = $0 }
                    .refreshable {
                        await browse.refresh()
                        stage = .loading
                    }
            }
        }
        .background(Theme.surface)
        .navigationTitle("Gallery")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if !voiceOver, !switchControl, stage != .unavailable {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(asList ? "Show the field" : "Show as a list", systemImage: asList ? "circle.hexagongrid" : "list.bullet") {
                        stage = .loading
                        asList.toggle()
                    }
                }
            }
        }
        // Back from a while away: the connection may be too.
        .onChange(of: scenePhase) { if scenePhase == .active, stage == .unavailable { stage = .loading } }
        .sheet(item: $card) { GalleryCard(type: $0) }
    }

    private func field(_ page: GalleryPage) -> some View {
        GalleryField(page: page, counts: browse.gallery.mapValues(\.count), active: scenePhase == .active, stage: $stage) { card = $0 }
            .opacity(stage == .drawn ? 1 : 0)
            .animation(.easeOut(duration: 0.2), value: stage)
            .ignoresSafeArea()
            .accessibilityHidden(true)
        .overlay { if stage == .loading { ProgressView() } }
        .task(id: stage) {
            // A page that loads and never draws is as good as none.
            guard stage == .loading else { return }
            try? await Task.sleep(for: .seconds(20))
            if !Task.isCancelled { stage = .unavailable }
        }
    }
}

// MARK: - The types, natively

private struct TypesList: View {
    let offline: Bool
    let open: (GalleryType) -> Void
    @Environment(AppModel.self) private var model

    var body: some View {
        let things = model.browse.gallery
        List {
            Section {
                ForEach(GalleryType.all.filter { things[$0.key] != nil }) { row($0, count: things[$0.key]?.count ?? 0) }
            } footer: {
                if offline { Text("The Gallery is drawn from the web the first time, and that didn't work just now. Pull down to try again.") }
            }
            Section("Not saved yet") {
                ForEach(GalleryType.all.filter { things[$0.key] == nil }) { row($0, count: 0) }
            }
        }
        .scrollContentBackground(.hidden)
    }

    private func row(_ type: GalleryType, count: Int) -> some View {
        Button { open(type) } label: {
            HStack(spacing: 14) {
                Image(systemName: type.symbol).frame(width: 28).foregroundStyle(count > 0 ? Theme.primary : Theme.quiet).accessibilityHidden(true)
                Text(type.title).foregroundStyle(count > 0 ? Theme.ink : Theme.quiet)
                Spacer()
                if count > 0 { Text("\(count)").font(.body.monospacedDigit()).foregroundStyle(Theme.quiet) }
            }
        }
        .listRowBackground(Theme.card)
    }
}

/// What a type is and the person's things of it. A thing opens over the card, so the field stays where it was.
private struct GalleryCard: View {
    let type: GalleryType
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var path: [ItemRoute] = []
    @State private var detent = PresentationDetent.medium
    @Namespace private var zoom

    var body: some View {
        let things = model.browse.gallery[type.key] ?? []
        NavigationStack(path: $path) {
            List {
                VStack(alignment: .leading, spacing: 6) {
                    Text(things.isEmpty ? "Not saved yet" : "\(things.count) \(things.count == 1 ? "thing" : "things") saved")
                        .font(.footnote.weight(.semibold)).foregroundStyle(Theme.primary)
                    Text(type.title).font(.system(.title, design: .serif)).foregroundStyle(Theme.ink).accessibilityAddTraits(.isHeader)
                    Text(type.about).foregroundStyle(Theme.ink)
                    if things.isEmpty {
                        Text(type.canSave ? "Save your first from any app's share sheet." : "Menagerie will learn to save these.")
                            .font(.footnote).foregroundStyle(Theme.quiet).padding(.top, 4)
                    }
                }
                .listRowBackground(Color.clear)
                .listRowSeparator(.hidden)
                ForEach(things) { thing in
                    let route = ItemRoute(item: thing.item.id, collection: thing.collection)
                    Button { Task { await open(route) } } label: {
                        ThingRow(entity: thing.item.entity, picture: thing.item.picture, note: thing.item.note, route: route)
                    }
                    .buttonStyle(.plain)
                    .listRowBackground(Color.clear)
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .background(Theme.surface)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() } } }
            .navigationBarTitleDisplayMode(.inline)
            .navigationDestination(for: ItemRoute.self) { ItemScreen(route: $0).zoomDestination($0, in: zoom) }
        }
        .environment(\.zoomNamespace, zoom)
        .presentationDetents([.medium, .large], selection: $detent)
        .presentationBackground(Theme.surface)
    }

    /// The item screen reads its collection, which may not be in memory yet.
    private func open(_ route: ItemRoute) async {
        await model.browse.load(route.collection)
        detent = .large
        path = [route]
    }
}

// MARK: - The field

enum GalleryStage { case loading, drawn, unavailable }

/// The render origin's gallery page. It gets counts, words and colors, and no
/// token, cookie or bridge of the share sheet's; it may only say it is ready,
/// drawn or unable, and which type was tapped.
private struct GalleryField: UIViewRepresentable {
    static let handler = "menagerieRender"
    /// Kept between launches, so the page draws with no connection once it has been loaded. Shared with nothing.
    private static let store = WKWebsiteDataStore(forIdentifier: UUID(uuidString: "6B0E4C52-7B0D-4C7E-9C43-5C1F6E6A7A11")!)

    let page: GalleryPage
    let counts: [String: Int]
    let active: Bool
    @Binding var stage: GalleryStage
    let selected: (GalleryType) -> Void
    @Environment(\.colorScheme) private var scheme

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = Self.store
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        configuration.preferences.isTextInteractionEnabled = false
        configuration.userContentController.add(Relay(context.coordinator), name: Self.handler)
        let view = FieldWebView(frame: .zero, configuration: configuration)
        view.placed = { [weak coordinator = context.coordinator] in coordinator?.update() }
        view.navigationDelegate = context.coordinator
        view.isOpaque = false
        view.backgroundColor = .clear
        view.allowsLinkPreview = false
        view.scrollView.backgroundColor = .clear
        view.scrollView.isScrollEnabled = false
        view.scrollView.bounces = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
        context.coordinator.load(in: view, cached: false)
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        context.coordinator.parent = self
        context.coordinator.update()
    }

    static func dismantleUIView(_ view: WKWebView, coordinator: Coordinator) {
        view.stopLoading()
        view.navigationDelegate = nil
        view.configuration.userContentController.removeScriptMessageHandler(forName: handler)
    }

    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate {
        var parent: GalleryField
        private weak var webView: WKWebView?
        private var ready = false
        private var sent: String?
        private var sentActive = true
        private var fromCache = false
        private var committed = false
        private var restarts = 0
        private let began = ContinuousClock.now

        init(_ parent: GalleryField) { self.parent = parent }

        func load(in view: WKWebView, cached: Bool) {
            webView = view
            ready = false
            fromCache = cached
            committed = false
            view.load(URLRequest(url: parent.page.url, cachePolicy: cached ? .returnCacheDataDontLoad : .useProtocolCachePolicy, timeoutInterval: 15))
        }

        /// Hands over what changed. Nothing while the app is away: the system
        /// tries both appearances then, for its pictures of the app.
        func update() {
            guard ready, let webView, webView.window != nil else { return }
            if sentActive != parent.active {
                sentActive = parent.active
                receive("{\"away\":\(!parent.active)}")
            }
            // The view runs under the bars, so its own insets say how much of it is clear.
            let clear = webView.safeAreaInsets
            let center = CGPoint(x: (clear.left - clear.right) / 2, y: (clear.top - clear.bottom) / 2)
            guard parent.active, let params = GalleryPage.params(counts: parent.counts, dark: parent.scheme == .dark, center: center),
                  params != sent else { return }
            sent = params
            receive(params)
        }

        private func receive(_ json: String) {
            webView?.evaluateJavaScript("window.menagerie.receive(\(json))") { _, _ in }
        }

        private func set(_ stage: GalleryStage) {
            if parent.stage != stage { parent.stage = stage }
        }

        fileprivate func received(_ message: WKScriptMessage) {
            let from = message.frameInfo.securityOrigin
            guard message.frameInfo.isMainFrame, parent.page.isOrigin(scheme: from.protocol, host: from.host, port: from.port),
                  parent.page.isPage(message.webView?.url), let message = GalleryMessage(message.body) else { return }
            switch message {
            case .ready:
                ready = true
                sent = nil
                sentActive = true
                update()
            case .rendered:
                #if DEBUG
                if parent.stage == .loading { Logger(subsystem: "com.artifact.menagerie", category: "gallery").notice("first frame after \((ContinuousClock.now - self.began).description, privacy: .public), from cache only: \(self.fromCache, privacy: .public)") }
                #endif
                set(.drawn)
            case .failed: set(.unavailable)
            case .selected(let type): if let type { parent.selected(type) }
            }
        }

        // MARK: Loading, and only this page

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            decisionHandler(action.targetFrame?.isMainFrame == true && parent.page.isPage(action.request.url) ? .allow : .cancel)
        }

        /// A render origin without the page answers 404 with a page of its own.
        func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                     decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
            let status = (response.response as? HTTPURLResponse)?.statusCode
            decisionHandler(status == 200 ? .allow : .cancel)
            if status != 200 { set(.unavailable) }
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            if fromCache { return set(.unavailable) }
            guard parent.stage != .unavailable, (error as NSError).code != NSURLErrorCancelled else { return }
            // No connection: the copy from last time, if there is one. WebKit
            // takes ten seconds to say there is none; a copy starts at once.
            load(in: webView, cached: true)
            Task { [weak self] in
                try? await Task.sleep(for: .seconds(2))
                if let self, self.fromCache, !self.committed { self.set(.unavailable) }
            }
        }

        func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { committed = true }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { set(.unavailable) }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            restarts += 1
            guard restarts <= 2 else { return set(.unavailable) }
            set(.loading)
            load(in: webView, cached: false)
        }
    }

    /// Says when it is on screen and when the bars over it change, which SwiftUI doesn't.
    private final class FieldWebView: WKWebView {
        var placed: () -> Void = {}
        override func didMoveToWindow() {
            super.didMoveToWindow()
            placed()
        }
        override func safeAreaInsetsDidChange() {
            super.safeAreaInsetsDidChange()
            placed()
        }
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
