import MenagerieKit
import SwiftUI

struct ContentView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        Group {
            switch model.state {
            case .signedOut: WelcomeView()
            case .signingIn: ProgressView("Signing in…")
            case .signedIn(let person): SettingsView(person: person)
            }
        }
        .fullScreenCover(isPresented: $model.showingSite) {
            SafariView(url: Menagerie.origin).ignoresSafeArea()
        }
        .sheet(item: $model.openItem) { item in
            ItemView(item: item, loader: model.loader(for: item))
        }
    }
}

struct WelcomeView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        VStack(spacing: 24) {
            Spacer()
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .fill(Color.accentColor)
                .frame(width: 96, height: 96)
                .overlay(Text("m.").font(.system(size: 48, design: .serif).italic()).foregroundStyle(.white))
            VStack(spacing: 8) {
                Text("Menagerie").font(.largeTitle.bold())
                Text("Sign in once. Then save from the share sheet and Safari.")
                    .font(.body).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }
            if let error = model.error {
                Text(error).font(.footnote).foregroundStyle(.red).multilineTextAlignment(.center)
            }
            Spacer()
            Button("Sign in") { model.signIn() }
                .buttonStyle(.borderedProminent).controlSize(.large)
        }
        .padding(32)
    }
}

struct SettingsView: View {
    @Environment(AppModel.self) private var model
    let person: Person?

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button {
                        model.showingSite = true
                    } label: {
                        Label("Open Menagerie", systemImage: "safari")
                    }
                }
                Section("Signed in as") {
                    if let person {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(person.displayName)
                            Text("@\(person.handle)").font(.footnote).foregroundStyle(.secondary)
                        }
                    } else {
                        Text("Loading…").foregroundStyle(.secondary)
                    }
                }
                if let message = model.inboxMessage {
                    Section("Shared from other apps") { Text(message) }
                }
                Section {
                    Text("Save from any app with the share sheet, or from Safari's extension menu. Turn the Safari extension on in Settings › Apps › Safari › Extensions.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                Section {
                    Button("Sign out", role: .destructive) { Task { await model.signOut() } }
                }
            }
            .navigationTitle("Menagerie")
            .alert("Something went wrong", isPresented: Binding(
                get: { model.error != nil }, set: { if !$0 { model.error = nil } }
            )) {
                Button("OK") {}
            } message: {
                Text(model.error ?? "")
            }
        }
    }
}
