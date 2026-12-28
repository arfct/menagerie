import MapKit
import MenagerieKit
import SwiftUI

/// Where an item is: its own id, in a collection.
struct ItemRoute: Hashable {
    let item: String
    let collection: String
}

/// An item in its collection: the thing, its note and tags, its content, its links, and what people said.
struct ItemScreen: View {
    let route: ItemRoute
    @Environment(AppModel.self) private var model
    @State private var read: AnchorsRead?
    /// Where the item can be sent; no Share button until it is known, or when it would open for no one else.
    @State private var share: URL?
    @State private var problem: String?

    private var browse: BrowseModel { model.browse }

    var body: some View {
        Group {
            if let item = browse.item(route.item, in: route.collection) {
                ScrollView { content(item).padding().frame(maxWidth: 720).frame(maxWidth: .infinity) }
                    .scrollDismissesKeyboard(.interactively)
                    .toolbar { toolbar(item) }
            } else {
                ContentUnavailableView("This isn't in the collection any more", systemImage: "tray")
            }
        }
        .background(Theme.surface)
        .navigationBarTitleDisplayMode(.inline)
        .task { await browse.load(route.collection) }
        .task { await readAnchors() }
        .task { await readShare() }
        .alert("That didn't work", isPresented: Binding(get: { problem != nil }, set: { if !$0 { problem = nil } })) {
            Button("OK") {}
        } message: {
            Text(problem ?? "")
        }
    }

    @ViewBuilder private func content(_ item: Item) -> some View {
        let entity = item.entity
        VStack(alignment: .leading, spacing: 20) {
            if let picture = item.picture { ItemPicture(url: picture) }
            VStack(alignment: .leading, spacing: 6) {
                Text(entity.title ?? "Untitled").font(.system(.title, design: .serif))
                    .accessibilityAddTraits(.isHeader)
                Text([browse.catalog.label(of: entity), browse.catalog.subtitle(of: entity)].compactMap { $0 }.joined(separator: " · "))
                    .font(.subheadline).foregroundStyle(Theme.quiet)
            }
            if let note = item.note, !note.isEmpty {
                Text(note).font(.system(.body, design: .serif).italic())
            }
            if let tags = item.tags, !tags.isEmpty {
                Text(tags.map { "#\($0)" }.joined(separator: "  ")).font(.footnote).foregroundStyle(Theme.quiet)
            }
            ThingContent(entity: entity, drawing: browse.catalog.drawing(of: entity))
            LinksTab(entity: entity, anchors: read?.anchors ?? [], syncing: read?.syncing == true)
            Divider().overlay(Theme.line)
            CommentsView(route: route, canComment: browse.details[route.collection]?.canComment == true)
        }
        .foregroundStyle(Theme.ink)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ToolbarContentBuilder private func toolbar(_ item: Item) -> some ToolbarContent {
        ToolbarItemGroup(placement: .topBarTrailing) {
            let reactions = item.reactions ?? Reactions()
            Button {
                Task {
                    do { try await browse.toggleHeart(item.id, in: route.collection) } catch { problem = error.localizedDescription }
                }
            } label: {
                HStack(spacing: 4) {
                    // Another emoji of theirs, given on the website, shows as itself.
                    if let mine = reactions.mine, mine != Reactions.heart {
                        Text(mine)
                    } else {
                        Image(systemName: reactions.mine == nil ? "heart" : "heart.fill")
                    }
                    if reactions.total > 0 { Text("\(reactions.total)").font(.footnote.monospacedDigit()) }
                }
                .foregroundStyle(reactions.mine == nil ? Theme.ink : Theme.heart)
            }
            .accessibilityLabel(reactions.mine == nil ? "Heart" : "Remove your reaction")
            .accessibilityValue("\(reactions.total)")
            if let share { ShareLink(item: share) }
        }
    }

    /// The item's address in this collection, which opens it full screen (plans/69).
    private func readShare() async {
        await browse.load(route.collection)
        guard let entity = browse.item(route.item, in: route.collection)?.entity else { return }
        share = try? await browse.api.shareLinks(of: entity.id).url(in: route.collection)
    }

    /// As ItemView reads them: again every 4 s while the server is still reading, four times at most.
    private func readAnchors() async {
        await browse.load(route.collection)
        guard let entity = browse.item(route.item, in: route.collection)?.entity else { return }
        for attempt in 1...4 {
            guard let next = try? await browse.api.anchors(of: entity.id) else { return }
            read = next
            guard next.syncing, attempt < 4 else { return }
            try? await Task.sleep(for: .seconds(4))
        }
    }
}

private struct ItemPicture: View {
    let url: URL

    var body: some View {
        AsyncImage(url: url) { phase in
            switch phase {
            case .success(let image):
                image.resizable().aspectRatio(contentMode: .fit)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .frame(maxWidth: .infinity, maxHeight: 420)
            case .failure:
                EmptyView()
            default:
                Theme.well.frame(height: 240).clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
        }
        .accessibilityHidden(true)
    }
}

/// The type's own content, by the rendering rule (plans/76).
struct ThingContent: View {
    let entity: Entity
    let drawing: Drawing
    @Environment(AppModel.self) private var model
    @State private var fetched: String?
    @State private var failed = false

    private var text: String? { entity.body ?? fetched }

    var body: some View {
        switch drawing {
        case .facts:
            if let summary = entity.summary { Text(summary) }
        case .map:
            if let summary = entity.summary { Text(summary) }
            if let at = entity.coordinate { PlaceMap(title: entity.title ?? "", latitude: at.latitude, longitude: at.longitude) }
        case .text:
            withText { Text($0).textSelection(.enabled) }
        case .web(let origin):
            withText { RendererView(entity: entity, content: $0, origin: origin) }
        }
    }

    /// The bytes, fetched when the record came without them.
    @ViewBuilder private func withText(@ViewBuilder _ draw: (String) -> some View) -> some View {
        if let text {
            draw(text)
        } else if failed {
            Link("Open on the website", destination: Menagerie.entityURL(entity.id)).foregroundStyle(.tint)
        } else {
            ProgressView().task {
                do { fetched = try await model.browse.api.text(of: entity.id) } catch { failed = true }
            }
        }
    }
}

private struct PlaceMap: View {
    let title: String
    let latitude: Double
    let longitude: Double

    var body: some View {
        let at = CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
        VStack(alignment: .leading, spacing: 8) {
            Map(initialPosition: .region(MKCoordinateRegion(center: at, latitudinalMeters: 900, longitudinalMeters: 900)),
                interactionModes: []) {
                Marker(title, coordinate: at)
            }
            .frame(height: 200)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            Button("Open in Maps", systemImage: "arrow.triangle.turn.up.right.diamond") {
                let place = MKMapItem(placemark: MKPlacemark(coordinate: at))
                place.name = title
                place.openInMaps()
            }
            .font(.subheadline)
        }
    }
}

// MARK: - Comments

private struct CommentsView: View {
    let route: ItemRoute
    let canComment: Bool
    @Environment(AppModel.self) private var model
    @State private var comments: [Comment]?
    @State private var draft = ""
    /// Kept while the same words are retried, so a lost answer can't post them twice.
    @State private var key = UUID().uuidString
    @State private var sending = false
    @State private var problem: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Comments").font(.headline).accessibilityAddTraits(.isHeader)
            if let comments {
                if comments.isEmpty { Text("None yet.").font(.subheadline).foregroundStyle(Theme.quiet) }
                ForEach(comments) { comment in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(comment.author?.displayName ?? "Deleted").font(.footnote.weight(.semibold)).foregroundStyle(Theme.quiet)
                        Text(comment.deleted == true ? "This comment was deleted." : comment.body)
                    }
                    .padding(.leading, comment.parentId == nil ? 0 : 20)
                    .accessibilityElement(children: .combine)
                }
            }
            if let problem { Text(problem).font(.footnote).foregroundStyle(Theme.quiet) }
            if canComment {
                HStack(alignment: .bottom) {
                    TextField("Add a comment", text: $draft, axis: .vertical)
                        .lineLimit(1...5)
                        .padding(.horizontal, 14).padding(.vertical, 10)
                        .background(Theme.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                        .onChange(of: draft) { key = UUID().uuidString }
                        .disabled(sending)
                    Button("Send", systemImage: "arrow.up.circle.fill") { Task { await send() } }
                        .labelStyle(.iconOnly).font(.title)
                        .disabled(sending || words.isEmpty)
                }
            }
        }
        .task {
            do { comments = try await model.browse.api.comments(on: route.item, in: route.collection) } catch is CancellationError {} catch {
                problem = "Comments need a connection."
            }
        }
    }

    private var words: String { draft.trimmingCharacters(in: .whitespacesAndNewlines) }

    private func send() async {
        sending = true
        defer { sending = false }
        do {
            let posted = try await model.browse.api.comment(words, on: route.item, key: key)
            comments = (comments ?? []) + [posted]
            draft = ""
            problem = nil
            await model.browse.countComment(on: route.item, in: route.collection)
        } catch {
            problem = "Couldn't post it. \(error.localizedDescription)"
        }
    }
}
