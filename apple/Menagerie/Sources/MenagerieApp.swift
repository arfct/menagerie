import SwiftUI

@main
struct MenagerieApp: App {
    @State private var model = AppModel()
    @Environment(\.scenePhase) private var scenePhase

    init() {
        // AsyncImage loads through this, so pictures seen once draw with no connection.
        URLCache.shared = URLCache(memoryCapacity: 64 << 20, diskCapacity: 512 << 20)
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(model)
                // The OAuth return as a Universal Link when the auth session
                // did not catch it, and menagerie:// from the extensions.
                .onOpenURL { url in model.handle(url) }
                .onChange(of: scenePhase) { _, phase in
                    if phase == .active { Task { await model.becameActive() } }
                }
        }
    }
}
