import MenagerieKit
import SwiftUI

struct ContentView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        Group {
            if model.isSignedIn { LibraryView() } else { HomeView() }
        }
        .sheet(isPresented: $model.showingSettings) { HomeView() }
        .sheet(item: $model.openItem) { item in
            ItemView(item: item, loader: model.loader(for: item))
        }
    }
}

/// The guides the home screen links to.
enum GuideKind: String, Hashable {
    case shareSheet = "share"
    case safariExtension = "safari"
}

/// The first screen signed out, and Settings signed in: the account, the
/// guides for saving from other apps, and the website.
struct HomeView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        NavigationStack(path: $model.guides) {
            List {
                if !model.isSignedIn {
                    Section {
                        Header()
                            .listRowSeparator(.hidden)
                            .listRowBackground(Color.clear)
                            .listRowInsets(EdgeInsets(top: 8, leading: 0, bottom: 16, trailing: 0))
                        Button {
                            model.signIn()
                        } label: {
                            Text(model.state == .signingIn ? "Signing in" : "Sign in").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .controlSize(.large)
                        .disabled(model.state == .signingIn)
                        .listRowBackground(Color.clear)
                        .listRowInsets(EdgeInsets())
                    }
                }

                Section("Guides") {
                    NavigationLink(value: GuideKind.shareSheet) {
                        GuideRowLabel(title: "Save from any app",
                                      detail: "Put Menagerie first in the share sheet.",
                                      systemImage: "square.and.arrow.up")
                    }
                    NavigationLink(value: GuideKind.safariExtension) {
                        GuideRowLabel(title: "Save from Safari",
                                      detail: "Turn on the Safari extension.",
                                      systemImage: "puzzlepiece.extension")
                    }
                }

                AccountSection()

                Section {
                    Button("Open the website", systemImage: "safari") { model.openSite() }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.surface)
            .navigationTitle(model.isSignedIn ? "Settings" : "Menagerie")
            .toolbar {
                if model.isSignedIn {
                    ToolbarItem(placement: .confirmationAction) { Button("Done") { model.showingSettings = false } }
                }
            }
            .toolbarTitleDisplayMode(.inline)
            .navigationDestination(for: GuideKind.self) { kind in
                switch kind {
                case .shareSheet: ShareSheetGuideView()
                case .safariExtension: SafariExtensionGuideView()
                }
            }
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

private struct Header: View {
    var body: some View {
        VStack(spacing: 12) {
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .fill(Color.accentColor)
                .frame(width: 84, height: 84)
                .overlay(Text("m.").font(.system(size: 42, design: .serif).italic()).foregroundStyle(.white))
                .accessibilityHidden(true)
            Text("Keep things, make lists, share them.")
                .font(.title3.weight(.semibold))
                .multilineTextAlignment(.center)
            Text("Save a link, a place, or a photo from any app with the share sheet. Your collections are here, with or without a connection.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
    }
}

private struct GuideRowLabel: View {
    let title: String
    let detail: String
    let systemImage: String

    var body: some View {
        Label {
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                Text(detail).font(.footnote).foregroundStyle(.secondary)
            }
        } icon: {
            Image(systemName: systemImage)
        }
    }
}

private struct AccountSection: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        switch model.state {
        case .signedOut, .signingIn:
            EmptyView()
        case .signedIn(let person):
            if let message = model.inboxMessage {
                Section("Shared from other apps") { Text(message) }
            }
            Section("Signed in as") {
                if let person {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(person.displayName)
                        Text("@\(person.handle)").font(.footnote).foregroundStyle(.secondary)
                    }
                } else {
                    Text("Your account").foregroundStyle(.secondary)
                }
                Button("Sign out", role: .destructive) { Task { await model.signOut() } }
            }
        }
    }
}

// MARK: - Guides

/// Pinning Menagerie to the front of the share sheet. "Show me in Safari"
/// opens the website and keeps the steps in picture in picture over Safari,
/// where the person taps Share for real.
struct ShareSheetGuideView: View {
    @Environment(\.scenePhase) private var scenePhase
    @State private var player = GuidePlayer(steps: GuideStep.pinToShareSheet(app: "Menagerie"))

    var body: some View {
        GuideScreenLayout(
            steps: player.steps,
            intro: "Menagerie is in every app's share sheet. Pin it to Favorites so it sits at the front of the row instead of at the end.",
            written: [
                "In Safari or any app, tap Share.",
                "Scroll the row of apps to the end and tap More.",
                "Tap Edit.",
                "Under Suggestions, tap + beside Menagerie.",
                "Tap Done. Menagerie now sits with your favorites at the front of the row.",
            ],
            footer: "Then tap Menagerie in any share sheet to save what you're looking at.",
            button: "Show me in Safari",
            action: { player.open(Menagerie.origin) }
        )
        .background { GuideHost(player: player).frame(width: 1, height: 1) }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { player.stop() }
        }
        .navigationTitle("Save from any app")
    }
}

/// Turning on the Safari extension. iOS has no public link to Safari's
/// extension settings, so the steps start from Settings' first page.
struct SafariExtensionGuideView: View {
    private let steps: [GuideStep] = [
        GuideStep(title: "Tap Apps", screen: .settings(page: "Settings", rows: [
            GuideRow(label: "General", kind: .link),
            GuideRow(label: "Privacy & Security", kind: .link),
            GuideRow(label: "Apps", kind: .link),
        ], target: 2)),
        GuideStep(title: "Tap Safari", screen: .settings(page: "Apps", rows: [
            GuideRow(label: "Photos", kind: .link),
            GuideRow(label: "Safari", kind: .link),
            GuideRow(label: "Shortcuts", kind: .link),
        ], target: 1)),
        GuideStep(title: "Tap Extensions", screen: .settings(page: "Safari", rows: [
            GuideRow(label: "Search Engine", kind: .link),
            GuideRow(label: "AutoFill", kind: .link),
            GuideRow(label: "Extensions", kind: .link),
        ], target: 2)),
        GuideStep(title: "Tap Menagerie", screen: .settings(page: "Extensions", rows: [
            GuideRow(label: "Menagerie", kind: .link),
        ], target: 0)),
        GuideStep(title: "Turn on Allow Extension", screen: .settings(page: "Menagerie", rows: [
            GuideRow(label: "Allow Extension", kind: .toggle),
        ], target: 0)),
    ]

    var body: some View {
        GuideScreenLayout(
            steps: steps,
            intro: "The extension saves the page you're on without opening the share sheet.",
            written: [
                "Open Settings and tap Apps.",
                "Tap Safari, then Extensions.",
                "Tap Menagerie and turn on Allow Extension.",
            ],
            footer: "In Safari, open the page menu and tap Menagerie to save the page.",
            button: nil,
            action: {}
        )
        .navigationTitle("Save from Safari")
    }
}

/// A guide screen: the looping drawing, the written steps, and one action.
private struct GuideScreenLayout: View {
    let steps: [GuideStep]
    let intro: String
    let written: [String]
    let footer: String
    let button: String?
    let action: () -> Void

    var body: some View {
        List {
            Section {
                GuideView(steps: steps)
                    .listRowInsets(EdgeInsets())
            } footer: {
                Text(intro)
            }
            Section {
                ForEach(written.indices, id: \.self) { index in
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        Text("\(index + 1)")
                            .font(.subheadline.monospacedDigit().weight(.semibold))
                            .foregroundStyle(.secondary)
                        Text(written[index])
                    }
                }
            } footer: {
                Text(footer)
            }
            if let button {
                Section {
                    Button(action: action) {
                        Text(button).frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.large)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                }
            }
        }
        .toolbarTitleDisplayMode(.inline)
    }
}
