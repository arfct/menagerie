import MenagerieKit
import SwiftUI

/// One picture of a collection's cover: a stored one, or a thing to draw.
struct CoverTile: Equatable {
    var url: URL?
    var entity: Entity?
}

/// What the screens draw: the library on the phone, kept current from the API.
@MainActor @Observable
final class BrowseModel {
    private(set) var collections: [CollectionSummary] = []
    private(set) var details: [String: CollectionDetail] = [:]
    private(set) var catalog = TypeCatalog()
    /// The person's things by gallery type.
    private(set) var gallery: [String: [GalleryThing]] = [:]
    private(set) var syncing = false
    /// Why the last sync didn't finish; what is on screen is the copy from before.
    private(set) var syncProblem: String?

    let api: MenagerieAPI
    let thumbnails: Thumbnailer
    private let library: Library
    private var syncTask: Task<Void, Never>?

    init(api: MenagerieAPI, library: Library = .standard()) {
        self.api = api
        thumbnails = Thumbnailer(read: api.text(of:))
        self.library = library
    }

    /// Draws from the phone, with no connection needed.
    func open() async {
        collections = await library.collections
        if let held = await library.catalog() { catalog = held }
        await thumbnails.open()
        gallery = await library.gallery(catalog)
    }

    func refresh() async {
        if let syncTask { return await syncTask.value }
        let task = Task { await sync() }
        syncTask = task
        await task.value
        syncTask = nil
    }

    private func sync() async {
        syncing = true
        defer { syncing = false }
        do {
            // A type's words and renderer can be new since the last launch; the old copy does when this fails.
            if let fresh = try? await api.catalog() {
                catalog = fresh
                try await library.store(fresh)
                await thumbnails.refresh(fresh.registry)
            }
            try await library.sync(with: api)
            syncProblem = nil
        } catch is CancellationError {
            return
        } catch let error as URLError {
            if error.code == .cancelled { return }
            syncProblem = "Offline. Showing what's on this phone."
        } catch {
            syncProblem = "Couldn't update. \(error.localizedDescription)"
        }
        collections = await library.collections
        for id in details.keys { details[id] = await library.collection(id) }
        gallery = await library.gallery(catalog)
    }

    /// Stops the sync before clearing, so nothing of this account is written after.
    func clear() async {
        syncTask?.cancel()
        await syncTask?.value
        await library.clear()
        await thumbnails.clear()
        collections = []
        details = [:]
        gallery = [:]
        syncProblem = nil
    }

    func load(_ id: String) async {
        if details[id] == nil { details[id] = await library.collection(id) }
    }

    /// The first four things of a collection that have a picture or can be drawn one.
    func cover(of collection: CollectionSummary) async -> [CoverTile] {
        let missing = collection.previews.contains { $0.previewUrl == nil }
        let items = missing ? await library.collection(collection.id)?.items ?? [] : []
        return collection.previews.prefix(4).compactMap { preview in
            if let url = preview.previewUrl.flatMap(URL.init(string:)) { return CoverTile(url: url) }
            guard let entity = items.first(where: { $0.entity.id == preview.entityId })?.entity,
                  catalog.previewScript(of: entity) != nil else { return nil }
            return CoverTile(entity: entity)
        }
    }

    /// The website's search, or the phone's own copy when it can't be reached.
    func search(_ query: String) async -> SearchResults {
        if let found = try? await api.search(query) { return found }
        return await library.search(query)
    }

    func item(_ id: String, in collection: String) -> Item? {
        details[collection]?.items.first { $0.id == id }
    }

    /// Shows the heart at once, and puts it back if the server refuses.
    func toggleHeart(_ id: String, in collection: String) async throws {
        guard let item = item(id, in: collection) else { return }
        let before = item.reactions ?? Reactions()
        let on = before.mine == nil
        var guess = before
        if let mine = before.mine {
            guess.counts[mine] = max(0, (guess.counts[mine] ?? 1) - 1)
        } else {
            guess.counts[Reactions.heart, default: 0] += 1
        }
        guess.mine = on ? Reactions.heart : nil
        guess.total = max(0, before.total + (on ? 1 : -1))
        await set(guess, on: id, in: collection)
        do {
            await set(try await api.setHeart(on, item: id, in: collection), on: id, in: collection)
            // A heart also puts the thing in Saved, or takes it out.
            Task { await refresh() }
        } catch {
            await set(before, on: id, in: collection)
            throw error
        }
    }

    func countComment(on id: String, in collection: String) async {
        await change(id, in: collection) { $0.commentCount = ($0.commentCount ?? 0) + 1 }
    }

    private func set(_ reactions: Reactions, on id: String, in collection: String) async {
        await change(id, in: collection) { $0.reactions = reactions }
    }

    private func change(_ id: String, in collection: String, _ edit: (inout Item) -> Void) async {
        guard let at = details[collection]?.items.firstIndex(where: { $0.id == id }) else { return }
        edit(&details[collection]!.items[at])
        try? await library.update(details[collection]!.items[at], in: collection)
    }
}
