import MapKit
import MenagerieKit
import SwiftUI

/// One collection as a list, a grid, or a map of its places.
struct CollectionView: View {
    enum Layout: String, CaseIterable {
        case list = "List", grid = "Grid", map = "Map"
        var icon: String {
            switch self {
            case .list: "list.bullet"
            case .grid: "square.grid.2x2"
            case .map: "map"
            }
        }
    }

    let id: String
    @Environment(AppModel.self) private var model
    @Environment(\.colorScheme) private var scheme
    @Environment(\.displayScale) private var scale
    @State private var chosen: Layout?

    var body: some View {
        Group {
            if let collection = model.browse.details[id] {
                content(collection)
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .background(Theme.surface)
        .task(id: "\(model.browse.syncing) \(model.browse.thumbnails.round) \(scheme)") {
            await model.browse.load(id)
            let bare = model.browse.details[id]?.items.filter { $0.picture == nil }.map(\.entity) ?? []
            await model.browse.thumbnails.expect(Array(bare.prefix(60)), in: model.browse.catalog, dark: scheme == .dark, scale: scale)
        }
    }

    @ViewBuilder private func content(_ collection: CollectionDetail) -> some View {
        let places = collection.items.compactMap(PlacePin.init)
        let layout = chosen ?? opening(collection, places: places)
        Group {
            if layout == .map {
                PlacesMap(pins: places) { model.path.append(ItemRoute(item: $0, collection: id)) }
            } else {
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 20) {
                        ForEach(Array(collection.grouped.enumerated()), id: \.offset) { _, group in
                            if let header = group.section?.header, !header.isEmpty { SectionHeader(markdown: header) }
                            if layout == .grid { Tiles(items: group.items, collection: id) } else { Rows(items: group.items, collection: id) }
                        }
                        if collection.items.isEmpty { Text("Nothing here yet.").foregroundStyle(Theme.quiet) }
                        if collection.next != nil, let site = URL(string: collection.url) {
                            Link("The rest of its \(collection.itemCount) things are on the website", destination: site).font(.footnote)
                        }
                    }
                    .padding()
                }
                .refreshable { await model.browse.refresh() }
            }
        }
        .navigationTitle(collection.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Menu("View", systemImage: layout.icon) {
                    Picker("View", selection: Binding(get: { layout }, set: { chosen = $0 })) {
                        ForEach(Layout.allCases.filter { $0 != .map || !places.isEmpty }, id: \.self) {
                            Label($0.rawValue, systemImage: $0.icon)
                        }
                    }
                }
                if let site = URL(string: collection.url) { ShareLink(item: site) }
            }
        }
    }

    private func opening(_ collection: CollectionDetail, places: [PlacePin]) -> Layout {
        switch collection.defaultView {
        case "grid": .grid
        case "map", "many": !places.isEmpty && places.count == collection.items.count ? .map : .list
        default: .list
        }
    }
}

private struct SectionHeader: View {
    let markdown: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(Array(markdown.split(separator: "\n").enumerated()), id: \.offset) { _, line in
                let heading = line.hasPrefix("#")
                let text = heading ? String(line.drop { $0 == "#" }).trimmingCharacters(in: .whitespaces) : String(line)
                Text((try? AttributedString(markdown: text)) ?? AttributedString(text))
                    .font(heading ? .system(.title3, design: .serif).bold() : .body)
                    .accessibilityAddTraits(heading ? .isHeader : [])
            }
        }
        .foregroundStyle(Theme.ink)
    }
}

private struct Rows: View {
    let items: [Item]
    let collection: String

    var body: some View {
        LazyVStack(spacing: 0) {
            ForEach(items) { item in
                let route = ItemRoute(item: item.id, collection: collection)
                NavigationLink(value: route) {
                    ThingRow(entity: item.entity, picture: item.picture, note: item.note, route: route).padding(.vertical, 10)
                }
                .buttonStyle(.plain)
                Divider().overlay(Theme.line)
            }
        }
    }
}

private struct Tiles: View {
    @Environment(AppModel.self) private var model
    let items: [Item]
    let collection: String

    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 14, alignment: .top)], spacing: 18) {
            ForEach(items) { item in
                let route = ItemRoute(item: item.id, collection: collection)
                NavigationLink(value: route) {
                    VStack(alignment: .leading, spacing: 6) {
                        Picture(url: item.picture, icon: TypeIcon.symbol(model.browse.catalog.type(of: item.entity)?.icon), entity: item.entity)
                            .aspectRatio(1, contentMode: .fit)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .zoomSource(route, cornerRadius: 14)
                        Text(item.entity.title ?? "Untitled")
                            .font(.subheadline.weight(.medium)).foregroundStyle(Theme.ink).lineLimit(2)
                    }
                }
                .buttonStyle(.plain)
            }
        }
    }
}

// MARK: - Map

struct PlacePin: Identifiable {
    let id: String
    let title: String
    let coordinate: CLLocationCoordinate2D

    init?(_ item: Item) {
        guard let at = item.entity.coordinate else { return nil }
        id = item.id
        title = item.entity.title ?? "Untitled"
        coordinate = CLLocationCoordinate2D(latitude: at.latitude, longitude: at.longitude)
    }
}

/// The collection's places. A pin shows its name; the name opens it.
private struct PlacesMap: View {
    let pins: [PlacePin]
    let open: (String) -> Void
    @State private var selected: String?

    var body: some View {
        Map(selection: $selected) {
            ForEach(pins) { Marker($0.title, coordinate: $0.coordinate).tag($0.id) }
        }
        .safeAreaInset(edge: .bottom) {
            if let pin = pins.first(where: { $0.id == selected }) {
                Button { open(pin.id) } label: {
                    HStack {
                        Text(pin.title).font(.headline)
                        Spacer()
                        Image(systemName: "chevron.right").foregroundStyle(Theme.quiet)
                    }
                    .foregroundStyle(Theme.ink)
                    .padding()
                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
                .padding()
            }
        }
    }
}
