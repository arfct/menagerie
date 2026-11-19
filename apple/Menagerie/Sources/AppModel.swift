import AuthenticationServices
import MenagerieKit
import SwiftUI

/// Signed in or not, who, and the sign-in in flight. The website does the
/// rest; this app exists so the extensions have a token to share.
@MainActor @Observable
final class AppModel {
    enum State: Equatable {
        case signedOut
        case signingIn
        case signedIn(Person?)
    }

    private(set) var state: State
    var error: String?
    /// The guides open on the home screen's navigation stack.
    var guides: [GuideKind] = []
    /// The item open natively, with its Links tab (plans/55).
    var openItem: OpenItem?
    /// What the last inbox drain did, for the settings screen.
    private(set) var inboxMessage: String?

    private let store = TokenStore()
    private let session: AuthSession
    private let flow = OAuthFlow(client: .ios)
    private let api: MenagerieAPI
    private let anchor = WindowAnchor()
    private var webAuth: ASWebAuthenticationSession?
    /// The PKCE pair and state of the sign-in in flight; the return must match.
    private var pending: (pkce: PKCE, state: String)?
    /// A DEBUG launch drew the signed-in screen with no account.
    private var isPreview = false

    init() {
        session = AuthSession(store: store, flow: flow)
        api = MenagerieAPI(tokens: session)
        state = (try? store.load()) != nil ? .signedIn(nil) : .signedOut
        #if DEBUG
        // Open an item at launch: an entity id, or `sample` for a place with
        // links and no account; MENAGERIE_ITEM_TAB=links starts on Links.
        let env = ProcessInfo.processInfo.environment
        if let id = env["MENAGERIE_OPEN_ITEM"], !id.isEmpty {
            openItem = OpenItem(id: id, tab: env["MENAGERIE_ITEM_TAB"] == "links" ? .links : .details)
        }
        // Open a guide at launch (`share` or `safari`), and draw the home
        // screen signed in with no account, for screenshots.
        if let guide = env["MENAGERIE_GUIDE"].flatMap(GuideKind.init(rawValue:)) { guides = [guide] }
        if env["MENAGERIE_PREVIEW_SIGNED_IN"] == "1" {
            state = .signedIn(try? JSONDecoder().decode(Person.self, from: Data(#"{"id":"preview","handle":"ada","displayName":"Ada Yonath"}"#.utf8)))
            isPreview = true
        }
        #endif
    }

    /// Where the open item and its links come from.
    func loader(for item: OpenItem) -> ItemLoader {
        #if DEBUG
        if item.id == SampleItem.id { return SampleItem.loader }
        #endif
        return ItemLoader(entity: { [api] in try await api.entity($0) }, anchors: { [api] in try await api.anchors(of: $0) })
    }

    var isSignedIn: Bool {
        if case .signedIn = state { return true }
        return false
    }

    // MARK: - Sign in

    func signIn() {
        guard state != .signingIn else { return }
        let pkce = PKCE()
        let nonce = PKCE.randomState()
        pending = (pkce, nonce)
        state = .signingIn
        error = nil

        let auth = ASWebAuthenticationSession(
            url: flow.authorizationURL(pkce: pkce, state: nonce),
            callback: .https(host: "menagerie.fyi", path: "/oauth/app")
        ) { [weak self] url, failure in
            Task { @MainActor in
                guard let self else { return }
                if let url, let callback = OAuthCallback(url: url) {
                    await self.complete(callback)
                } else if let failure, (failure as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
                    // A cancel is not an error, but the Universal Link may still
                    // arrive, so the pending pair stays until then.
                    self.state = .signedOut
                } else {
                    self.fail(failure?.localizedDescription ?? "Sign-in did not return a code.")
                }
            }
        }
        auth.presentationContextProvider = anchor
        // The site's own cookies are what keep the person signed in on the
        // web, so the sign-in should see them.
        auth.prefersEphemeralWebBrowserSession = false
        webAuth = auth
        auth.start()
    }

    func handle(_ url: URL) {
        if let callback = OAuthCallback(url: url) {
            webAuth?.cancel()
            Task { await complete(callback) }
        } else if url.scheme == Menagerie.scheme {
            switch url.host {
            case "signin": if !isSignedIn { signIn() }
            case "inbox": Task { await drainInbox() }
            // menagerie://e/{id}, or menagerie://e/{id}/links on the Links tab.
            case "e":
                let parts = url.pathComponents.filter { $0 != "/" }
                if let id = parts.first {
                    openItem = OpenItem(id: id, tab: parts.dropFirst().first == "links" ? .links : .details)
                }
            default: break
            }
        }
    }

    private func complete(_ callback: OAuthCallback) async {
        guard let pending, pending.state == callback.state else {
            fail("Sign-in returned with the wrong state. Try again.")
            return
        }
        self.pending = nil
        do {
            try await session.complete(code: callback.code, pkce: pending.pkce)
            // Land on the app's own screen: the person just closed one sheet
            // and should not get another one with the website in it.
            state = .signedIn(nil)
            await becameActive()
        } catch {
            fail(error.localizedDescription)
        }
    }

    private func fail(_ message: String) {
        pending = nil
        error = message
        state = .signedOut
    }

    func signOut() async {
        await session.signOut()
        state = .signedOut
        inboxMessage = nil
    }

    // MARK: - Foreground

    /// The website in Safari itself, where the person's session, passkeys,
    /// and share sheet are.
    func openSite() {
        UIApplication.shared.open(Menagerie.origin)
    }

    func becameActive() async {
        guard isSignedIn, !isPreview else { return }
        await drainInbox()
        do {
            state = .signedIn(try await api.me())
        } catch APIError.signedOut, APIError.unauthorized {
            state = .signedOut
        } catch {
            self.error = error.localizedDescription
        }
    }

    /// Posts what the share extension left behind: images and files become
    /// entities, then items in Saved. A failed upload goes back in the inbox
    /// for the next foreground.
    private func drainInbox() async {
        guard isSignedIn, let inbox = SharedInbox.shared() else { return }
        let pending = (try? inbox.drain()) ?? []
        guard !pending.isEmpty else { return }
        var saved = 0
        do {
            let collection = try await api.savedCollection()
            for input in pending {
                do {
                    let entity = try await api.createEntity(input)
                    _ = try await api.addItems(to: collection.id, [.entityId(entity.id)])
                    saved += 1
                } catch {
                    _ = try? inbox.write(input)
                }
            }
        } catch {
            for input in pending { _ = try? inbox.write(input) }
        }
        let left = pending.count - saved
        inboxMessage = left == 0
            ? "Saved \(saved) shared \(saved == 1 ? "item" : "items")."
            : "Saved \(saved); \(left) will retry next time."
    }
}

/// ASWebAuthenticationSession needs a window to present from.
private final class WindowAnchor: NSObject, ASWebAuthenticationPresentationContextProviding {
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.flatMap(\.windows).first(where: \.isKeyWindow) ?? ASPresentationAnchor()
    }
}
