import SwiftUI

@main
struct MenagerieApp: App {
    @State private var model = AppModel()
    @Environment(\.scenePhase) private var scenePhase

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
