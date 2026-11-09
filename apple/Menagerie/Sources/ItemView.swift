import MenagerieKit
import SwiftUI

// The item, natively, with its links (plans/55): Details and Links, the way
// the website's item view has them. Links leads with the view gathered from
// every source (`Sources.aggregate`, the port of the web's), then each link
// drawn the way Messages draws one: the picture across the top, then a band
// with the title and the site. Everything else about the thing is the
// website's, one tap away.

/// SwiftUI has an `Anchor` of its own; in this app the word means a thing's link.
typealias Anchor = MenagerieKit.Anchor

/// What to open: an entity by id, on a tab.
struct OpenItem: Identifiable, Equatable {
    enum Tab: Hashable { case details, links }
    let id: String
    var tab: Tab = .details
}

/// Where the item and its links come from: the API, or a sample in DEBUG.
struct ItemLoader {
    var entity: (String) async throws -> Entity
    var anchors: (String) async throws -> AnchorsRead
}

struct ItemView: View {
    let item: OpenItem
    let loader: ItemLoader
    @Environment(\.dismiss) private var dismiss
    @State private var entity: Entity?
    @State private var read: AnchorsRead?
    @State private var tab: OpenItem.Tab
    @State private var error: String?
    @State private var showingSite = false

    init(item: OpenItem, loader: ItemLoader) {
        self.item = item
        self.loader = loader
        _tab = State(initialValue: item.tab)
    }

    private var anchors: [Anchor] { read?.anchors ?? entity?.anchors ?? [] }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    Picker("Item", selection: $tab) {
                        Text("Details").tag(OpenItem.Tab.details)
                        Text(anchors.isEmpty ? "Links" : "Links \(anchors.count)").tag(OpenItem.Tab.links)
                    }
                    .pickerStyle(.segmented)

                    if let entity {
                        switch tab {
                        case .details: DetailsTab(entity: entity) { showingSite = true }
                        case .links: LinksTab(entity: entity, anchors: anchors, syncing: read?.syncing == true)
                        }
                    } else if let error {
                        Text(error).font(.footnote).foregroundStyle(.secondary)
                    } else {
                        ProgressView().frame(maxWidth: .infinity)
                    }
                }
                .padding()
            }
            .navigationTitle(entity?.title ?? "")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
            .fullScreenCover(isPresented: $showingSite) {
                SafariView(url: Menagerie.entityURL(item.id)).ignoresSafeArea()
            }
        }
        .task {
            do { entity = try await loader.entity(item.id) } catch { self.error = error.localizedDescription }
        }
        .task { await readAnchors() }
    }

    /// Links read for the first time come back a few seconds later: read
    /// again every 4 s while the server says it is still reading, four reads
    /// at most, as the web does.
    private func readAnchors() async {
        for attempt in 1...4 {
            guard let next = try? await loader.anchors(item.id) else { return }
            read = next
            guard next.syncing, attempt < 4 else { return }
            try? await Task.sleep(for: .seconds(4))
        }
    }
}

/// The thing as the app knows it, and the way to the rest of it.
private struct DetailsTab: View {
    let entity: Entity
    let openSite: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            if let picture = entity.previewUrl.flatMap(URL.init(string:)) {
                AsyncImage(url: picture) { image in
                    image.resizable().aspectRatio(contentMode: .fit)
                } placeholder: {
                    Color(.tertiarySystemFill).aspectRatio(1.5, contentMode: .fit)
                }
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .frame(maxHeight: 360)
            }
            VStack(alignment: .leading, spacing: 4) {
                Text(entity.title ?? "Untitled").font(.title2.bold())
                Text(entity.subtype ?? entity.mediaType).font(.subheadline).foregroundStyle(.secondary)
            }
            Button(action: openSite) {
                Label("Open in Menagerie", systemImage: "safari")
            }
            .buttonStyle(.bordered)
        }
    }
}

/// The gathered view, then each link as a card.
private struct LinksTab: View {
    let entity: Entity
    let anchors: [Anchor]
    let syncing: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            GatheredView(sources: Sources.aggregate(subtype: entity.subtype, body: entity.body, anchors: anchors))
            if !anchors.isEmpty {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 280), spacing: 12, alignment: .top)], spacing: 12) {
                    ForEach(anchors) { LinkCard(anchor: $0) }
                }
            }
            if syncing {
                Text("Reading its links…").font(.footnote).foregroundStyle(.secondary)
            }
        }
    }
}

/// The view gathered from every source, each part with where it came from.
/// Nothing when the sources say nothing past their titles.
private struct GatheredView: View {
    let sources: Sources
    @State private var open = false

    var body: some View {
        if !sources.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                if let about = sources.about {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(about.text)
                            .lineLimit(open ? nil : 5)
                            .onTapGesture { open = true }
                        if let url = URL(string: about.url) {
                            Link("— \(about.site)", destination: url).font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                }
                if !sources.ratings.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(sources.ratings, id: \.url) { rating in
                                if let url = URL(string: rating.url) {
                                    Link(destination: url) { RatingChip(rating: rating) }.buttonStyle(.plain)
                                }
                            }
                        }
                    }
                }
                if !sources.facts.isEmpty {
                    Grid(alignment: .leadingFirstTextBaseline, horizontalSpacing: 16, verticalSpacing: 6) {
                        ForEach(sources.facts, id: \.label) { fact in
                            GridRow {
                                Text(fact.label).font(.footnote.weight(.medium)).foregroundStyle(.secondary)
                                FactValue(fact: fact)
                            }
                        }
                    }
                }
            }
        }
    }
}

private struct RatingChip: View {
    let rating: Rating

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(rating.stars).font(.headline.monospacedDigit())
            Text(rating.count.map { "\(rating.site) · \($0.formatted())" } ?? rating.site)
                .font(.caption).foregroundStyle(.secondary)
        }
        .padding(.vertical, 8).padding(.horizontal, 12)
        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

private struct FactValue: View {
    let fact: Fact

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 0) {
            if let href = fact.href, let url = URL(string: href) {
                Link(fact.value, destination: url).foregroundStyle(.primary).underline()
            } else {
                Text(fact.value)
            }
            if let site = fact.site {
                Text(" · \(site)").font(.caption).foregroundStyle(.secondary)
            }
        }
        .font(.subheadline)
    }
}

/// One link as Messages shows it: the picture across the top at the link's
/// shape, then a band with the title, then the site's icon, name and rating. No
/// picture, or one that fails to load, gets a link glyph instead.
struct LinkCard: View {
    let anchor: Anchor
    @State private var broken = false
    @Environment(\.openURL) private var openURL

    private var pictureURL: URL? { broken ? nil : anchor.imageUrl.flatMap(URL.init(string:)) }

    private var siteLine: String {
        guard let rating = anchor.rating else { return anchor.site }
        let stars = Rating.stars(rating, scale: anchor.scale)
        return "\(anchor.site) · \(stars)\(anchor.ratingCount.map { " (\($0.formatted()))" } ?? "")"
    }

    var body: some View {
        Button {
            if let url = URL(string: anchor.url) { openURL(url) }
        } label: {
            VStack(spacing: 0) {
                if let pictureURL { picture(pictureURL) }
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(anchor.title ?? anchor.site).font(.subheadline.weight(.semibold)).lineLimit(2)
                        HStack(spacing: 6) {
                            if let icon = anchor.faviconUrl.flatMap(URL.init(string:)) { Favicon(url: icon) }
                            Text(siteLine).font(.footnote).foregroundStyle(.secondary).lineLimit(1)
                            if !anchor.isCanonical {
                                // No known source recognizes the link yet (plans/56).
                                Text("Unrecognized").font(.caption2).foregroundStyle(.secondary)
                                    .padding(.horizontal, 5)
                                    .overlay(RoundedRectangle(cornerRadius: 4).stroke(.secondary))
                            }
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    if pictureURL == nil {
                        Image(systemName: "link")
                            .foregroundStyle(.secondary)
                            .frame(width: 36, height: 36)
                            .background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                    }
                }
                .padding(.horizontal, 12).padding(.vertical, 10)
            }
            .background(Color(.secondarySystemBackground))
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .contentShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityHint(anchor.url)
    }

    private func picture(_ url: URL) -> some View {
        let shape = anchor.pictureShape
        return Color(.tertiarySystemFill)
            .aspectRatio(shape.ratio, contentMode: .fit)
            .overlay(alignment: shape.fit == .tall ? .top : .center) {
                AsyncImage(url: url) { phase in
                    switch phase {
                    case .success(let image):
                        image.resizable().aspectRatio(contentMode: shape.fit == .whole ? .fit : .fill)
                    case .failure:
                        Color.clear.onAppear { broken = true }
                    default:
                        Color.clear
                    }
                }
            }
            .clipped()
    }
}

/// The site's icon at 16 points beside its name. Nothing while it loads or when it can't be had.
private struct Favicon: View {
    let url: URL

    var body: some View {
        AsyncImage(url: url) { phase in
            if case .success(let image) = phase {
                image.resizable().interpolation(.high).aspectRatio(contentMode: .fit)
            } else {
                Color.clear
            }
        }
        .frame(width: 16, height: 16)
        .clipShape(RoundedRectangle(cornerRadius: 3, style: .continuous))
        .accessibilityHidden(true)
    }
}
