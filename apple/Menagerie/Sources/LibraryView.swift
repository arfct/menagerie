import MenagerieKit
import SwiftUI

/// The first screen: the person's collections, and search over them. A
/// collection opens beside it on iPad and over it on iPhone.
struct LibraryView: View {
    @Environment(AppModel.self) private var model
    @State private var query = ""
    @State private var results: SearchResults?
    @Namespace private var zoom

    private var browse: BrowseModel { model.browse }

    var body: some View {
        @Bindable var model = model
        NavigationSplitView {
            List(selection: $model.openCollection) {
                if query.trimmingCharacters(in: .whitespaces).isEmpty {
                    collections
                } else {
                    SearchRows(results: results)
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .background(Theme.surface)
            .navigationTitle("Collections")
            .navigationSplitViewColumnWidth(min: 300, ideal: 340)
            .searchable(text: $query, prompt: "Search your things")
            .task(id: query) { await search() }
            .refreshable { await browse.refresh() }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Settings", systemImage: "gearshape") { model.showingSettings = true }
                }
            }
        } detail: {
            NavigationStack(path: $model.path) {
                Group {
                    if let id = model.openCollection {
                        CollectionView(id: id).id(id)
                    } else {
                        ContentUnavailableView("Pick a collection", systemImage: "square.stack")
                            .background(Theme.surface)
                    }
                }
                .navigationDestination(for: ItemRoute.self) { route in
                    ItemScreen(route: route).zoomDestination(route, in: zoom)
                }
            }
            .environment(\.zoomNamespace, zoom)
        }
        .onChange(of: model.openCollection) { model.path = [] }
    }

    @ViewBuilder private var collections: some View {
        if let problem = browse.syncProblem {
            Text(problem).font(.footnote).foregroundStyle(Theme.quiet).listRowBackground(Color.clear)
        }
        let mine = browse.collections.filter { $0.role == .admin }
        let others = browse.collections.filter { $0.role != .admin }
        ForEach(mine) { CollectionRow(collection: $0) }
        if !others.isEmpty {
            Section("Shared and followed") {
                ForEach(others) { CollectionRow(collection: $0) }
            }
        }
        if browse.collections.isEmpty {
            Group {
                if browse.syncing {
                    ProgressView("Getting your collections").frame(maxWidth: .infinity)
                } else {
                    Text("Nothing here yet. Save something from any app's share sheet.").foregroundStyle(Theme.quiet)
                }
            }
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
        }
    }

    private func search() async {
        let words = query.trimmingCharacters(in: .whitespaces)
        guard !words.isEmpty else { results = nil; return }
        // Waits for a pause in the typing; the next letter cancels this.
        try? await Task.sleep(for: .milliseconds(250))
        guard !Task.isCancelled else { return }
        let found = await browse.search(words)
        if !Task.isCancelled { results = found }
    }
}

private struct CollectionRow: View {
    @Environment(AppModel.self) private var model
    let collection: CollectionSummary
    @State private var cover: [CoverTile]?

    var body: some View {
        HStack(spacing: 14) {
            Mosaic(pictures: cover ?? collection.pictures.map { CoverTile(url: $0) }, icon: collection.kind == "saved" ? "bookmark" : "square.stack")
            VStack(alignment: .leading, spacing: 3) {
                Text(collection.title).font(.system(.headline, design: .serif)).foregroundStyle(Theme.ink)
                Text(detail).font(.footnote).foregroundStyle(Theme.quiet).lineLimit(2)
            }
        }
        .padding(.vertical, 4)
        .tag(collection.id)
        .listRowBackground(Color.clear)
        .accessibilityElement(children: .combine)
        // Its things arrive after its row does, at the end of a sync.
        .task(id: [collection.id, collection.updatedAt, String(model.browse.syncing)]) { cover = await model.browse.cover(of: collection) }
    }

    private var detail: String {
        let count = "\(collection.itemCount) \(collection.itemCount == 1 ? "thing" : "things")"
        if collection.role != .admin { return "\(collection.owner.displayName) · \(count)" }
        return collection.description.map { "\(count) · \($0)" } ?? count
    }
}

/// The collection's picture: one, or four in a square.
private struct Mosaic: View {
    let pictures: [CoverTile]
    let icon: String

    var body: some View {
        Group {
            if pictures.count >= 4 {
                Grid(horizontalSpacing: 1, verticalSpacing: 1) {
                    GridRow { tile(0); tile(1) }
                    GridRow { tile(2); tile(3) }
                }
            } else {
                Picture(url: pictures.first?.url, icon: icon, entity: pictures.first?.entity)
            }
        }
        .frame(width: 60, height: 60)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .accessibilityHidden(true)
    }

    private func tile(_ at: Int) -> some View { Picture(url: pictures[at].url, icon: icon, entity: pictures[at].entity) }
}

private struct SearchRows: View {
    @Environment(AppModel.self) private var model
    let results: SearchResults?

    var body: some View {
        if let results {
            if results.isEmpty {
                Text("Nothing matches.").foregroundStyle(Theme.quiet).listRowBackground(Color.clear)
            }
            if !results.collections.isEmpty {
                Section("Collections") { ForEach(results.collections) { CollectionRow(collection: $0) } }
            }
            if !results.hits.isEmpty {
                Section("Things") {
                    ForEach(results.hits) { hit in
                        Button { Task { await model.open(hit) } } label: {
                            ThingRow(entity: hit.entity, picture: hit.entity.previewUrl.flatMap(URL.init(string:)), note: hit.note)
                        }
                        .buttonStyle(.plain)
                        .listRowBackground(Color.clear)
                    }
                }
            }
        } else {
            ProgressView().frame(maxWidth: .infinity).listRowBackground(Color.clear)
        }
    }
}

/// A thing in a list, for every type: its picture, name, and the type's card fields.
struct ThingRow: View {
    @Environment(AppModel.self) private var model
    let entity: Entity
    let picture: URL?
    let note: String?
    /// The item this row opens, when its picture grows into the screen.
    var route: ItemRoute?

    var body: some View {
        let catalog = model.browse.catalog
        HStack(alignment: .top, spacing: 14) {
            let picture = Picture(url: picture, icon: TypeIcon.symbol(catalog.type(of: entity)?.icon), entity: entity)
                .frame(width: 60, height: 60)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            if let route { picture.zoomSource(route, cornerRadius: 10) } else { picture }
            VStack(alignment: .leading, spacing: 3) {
                Text(entity.title ?? "Untitled").font(.body.weight(.medium)).foregroundStyle(Theme.ink)
                Text(catalog.subtitle(of: entity) ?? catalog.label(of: entity))
                    .font(.footnote).foregroundStyle(Theme.quiet).lineLimit(1)
                if let note, !note.isEmpty {
                    Text(note).font(.system(.subheadline, design: .serif).italic()).foregroundStyle(Theme.ink).lineLimit(3)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
