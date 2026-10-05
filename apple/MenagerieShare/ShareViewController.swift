import MenagerieKit
import UIKit

/// The share sheet's "Save to Menagerie": resolve what was shared, pick a
/// collection, save, offer to open it. Images and files go to the App Group
/// inbox instead, and the app uploads them on its next foreground.
final class ShareViewController: UIViewController {
    private enum Phase {
        case loading
        case needsSignIn
        case pick([Candidate])
        case confirm(Candidate)
        case saving
        case saved(entityId: String?, collection: Collection)
        case inbox(count: Int)
        case failed(String)
    }

    private let session = AuthSession()
    private lazy var api = MenagerieAPI(tokens: session)

    private var phase: Phase = .loading { didSet { render() } }
    private var collections: [Collection] = []
    private var chosen: Collection?

    private let card = UIView()
    private let headline = UILabel()
    private let subtitle = UILabel()
    private let choices = UIStackView()
    private let collectionButton = UIButton(configuration: .tinted())
    private let primaryButton = UIButton(configuration: .filled())
    private let secondaryButton = UIButton(configuration: .plain())

    override func viewDidLoad() {
        super.viewDidLoad()
        buildUI()
        render()
        Task { await start() }
    }

    // MARK: - Flow

    private func start() async {
        guard await session.isSignedIn else {
            phase = .needsSignIn
            return
        }
        let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
        let content = await SharedContent.load(from: items)

        async let lists = loadCollections()
        switch content {
        case .nothing:
            phase = .failed("Nothing here to save.")
        case .files(let inputs):
            guard let inbox = SharedInbox.shared() else {
                phase = .failed("Could not reach Menagerie's shared storage.")
                return
            }
            let written = inputs.filter { (try? inbox.write($0)) != nil }.count
            phase = written == 0 ? .failed("Could not keep those files.") : .inbox(count: written)
        case .page, .url, .text:
            await resolve(content)
        }
        _ = await lists
    }

    private func resolve(_ content: SharedContent) async {
        let hint: ResolveHint
        var fallback: URL?
        switch content {
        case .page(let url, _, let jsonld):
            hint = ResolveHint(url: url.absoluteString, body: jsonld)
            fallback = url
        case .url(let url):
            hint = ResolveHint(url: url.absoluteString)
            fallback = url
        case .text(let text):
            if let url = URL(string: text), url.scheme?.hasPrefix("http") == true, !text.contains(" ") {
                hint = ResolveHint(url: text)
                fallback = url
            } else {
                hint = ResolveHint(text: text)
            }
        default:
            return
        }
        do {
            var candidates = try await api.resolve(hint)
            if candidates.isEmpty, let fallback { candidates = [.link(fallback)] }
            if case .page(_, let title?, _) = content, candidates.count == 1, candidates[0].mediaType == "text/uri-list" {
                candidates[0].title = title
                candidates[0].entityInput?.title = String(title.prefix(200))
            }
            if candidates.isEmpty {
                phase = .failed("Menagerie could not tell what that is.")
            } else if let clear = Candidate.clearChoice(among: candidates) {
                phase = .confirm(clear)
            } else {
                phase = .pick(Array(candidates.prefix(5)))
            }
        } catch {
            phase = failure(error)
        }
    }

    /// Saved first, then the collections the person may add to.
    private func loadCollections() async {
        do {
            async let saved = api.savedCollection()
            async let mine = api.collections()
            let all = try await [saved] + mine.filter { $0.role.canAdd && $0.kind != "saved" }
            collections = all
            if chosen == nil { chosen = all.first }
            render()
        } catch {
            // Without the list the sheet still saves to Saved once it loads.
        }
    }

    private func save(_ candidate: Candidate) async {
        guard let input = candidate.itemInput else {
            phase = .failed("That result cannot be saved.")
            return
        }
        phase = .saving
        do {
            let target: Collection
            if let chosen { target = chosen } else { target = try await api.savedCollection() }
            let result = try await api.addItems(to: target.id, [input])
            let entityId = result.added.first?.entity.id ?? result.skipped.first ?? candidate.entityId
            phase = .saved(entityId: entityId, collection: target)
        } catch {
            phase = failure(error)
        }
    }

    private func failure(_ error: Error) -> Phase {
        switch error {
        case APIError.signedOut, APIError.unauthorized: return .needsSignIn
        default: return .failed(error.localizedDescription)
        }
    }

    // MARK: - Actions

    @objc private func primaryTapped() {
        switch phase {
        case .confirm(let candidate): Task { await save(candidate) }
        case .saved(let entityId, let collection):
            open(entityId.map(Menagerie.entityURL) ?? Menagerie.collectionURL(collection.id))
        case .inbox: open(URL(string: "\(Menagerie.scheme)://inbox")!)
        case .needsSignIn: open(URL(string: "\(Menagerie.scheme)://signin")!)
        default: break
        }
    }

    @objc private func secondaryTapped() {
        extensionContext?.completeRequest(returningItems: nil)
    }

    /// `open` is unreliable from a share extension and may take the sheet
    /// down, so the request completes either way.
    private func open(_ url: URL) {
        extensionContext?.open(url) { [weak self] _ in
            self?.extensionContext?.completeRequest(returningItems: nil)
        }
    }

    private func choose(_ collection: Collection) {
        chosen = collection
        render()
    }

    // MARK: - Rendering

    private func render() {
        choices.arrangedSubviews.forEach { $0.removeFromSuperview() }
        choices.isHidden = true
        collectionButton.isHidden = true
        primaryButton.isHidden = false
        primaryButton.isEnabled = true
        secondaryButton.setTitle("Cancel", for: .normal)

        switch phase {
        case .loading:
            headline.text = "Looking…"
            subtitle.text = "Asking Menagerie what this is."
            primaryButton.isHidden = true
        case .needsSignIn:
            headline.text = "Sign in to Menagerie in the app first"
            subtitle.text = "The share sheet uses the app's sign-in."
            primaryButton.setTitle("Open Menagerie", for: .normal)
        case .pick(let candidates):
            headline.text = "\(candidates.count) matches"
            subtitle.text = "Choose what to save."
            primaryButton.isHidden = true
            choices.isHidden = false
            for candidate in candidates {
                var config = UIButton.Configuration.gray()
                config.title = candidate.title ?? typeLabel(candidate.mediaType, subtype: candidate.entityInput?.subtype)
                config.subtitle = [typeLabel(candidate.mediaType, subtype: candidate.entityInput?.subtype), candidate.subtitle].compactMap { $0 }.joined(separator: " · ")
                config.titleAlignment = .leading
                let button = UIButton(configuration: config, primaryAction: UIAction { [weak self] _ in
                    self?.phase = .confirm(candidate)
                })
                button.contentHorizontalAlignment = .leading
                choices.addArrangedSubview(button)
            }
        case .confirm(let candidate):
            headline.text = candidate.title ?? "Untitled"
            subtitle.text = [typeLabel(candidate.mediaType, subtype: candidate.entityInput?.subtype), candidate.subtitle].compactMap { $0 }.joined(separator: " · ")
            collectionButton.isHidden = false
            collectionButton.configuration?.title = chosen?.title ?? "Saved"
            collectionButton.menu = UIMenu(children: collections.map { collection in
                UIAction(title: collection.title, state: collection.id == chosen?.id ? .on : .off) { [weak self] _ in
                    self?.choose(collection)
                }
            })
            collectionButton.showsMenuAsPrimaryAction = true
            collectionButton.isEnabled = !collections.isEmpty
            primaryButton.setTitle("Save", for: .normal)
        case .saving:
            headline.text = "Saving…"
            subtitle.text = nil
            primaryButton.isHidden = true
        case .saved(_, let collection):
            headline.text = "Saved"
            subtitle.text = "Added to \(collection.title)."
            primaryButton.setTitle("Open in Menagerie", for: .normal)
            secondaryButton.setTitle("Done", for: .normal)
        case .inbox(let count):
            headline.text = count == 1 ? "Kept 1 file" : "Kept \(count) files"
            subtitle.text = "Menagerie will finish saving when you open it."
            primaryButton.setTitle("Open Menagerie", for: .normal)
            secondaryButton.setTitle("Not now", for: .normal)
        case .failed(let message):
            headline.text = "Could not save"
            subtitle.text = message
            primaryButton.isHidden = true
            secondaryButton.setTitle("Close", for: .normal)
        }
    }

    private func buildUI() {
        view.backgroundColor = UIColor.black.withAlphaComponent(0.2)

        card.backgroundColor = .secondarySystemBackground
        card.layer.cornerRadius = 20
        card.layer.cornerCurve = .continuous
        card.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(card)

        headline.font = .preferredFont(forTextStyle: .headline)
        headline.textAlignment = .center
        headline.numberOfLines = 3

        subtitle.font = .preferredFont(forTextStyle: .subheadline)
        subtitle.textColor = .secondaryLabel
        subtitle.textAlignment = .center
        subtitle.numberOfLines = 0

        choices.axis = .vertical
        choices.spacing = 8

        collectionButton.configuration?.image = UIImage(systemName: "chevron.up.chevron.down")
        collectionButton.configuration?.imagePlacement = .trailing
        collectionButton.configuration?.imagePadding = 6

        primaryButton.addTarget(self, action: #selector(primaryTapped), for: .touchUpInside)
        secondaryButton.addTarget(self, action: #selector(secondaryTapped), for: .touchUpInside)

        let stack = UIStackView(arrangedSubviews: [headline, subtitle, choices, collectionButton, primaryButton, secondaryButton])
        stack.axis = .vertical
        stack.spacing = 10
        stack.setCustomSpacing(18, after: subtitle)
        stack.translatesAutoresizingMaskIntoConstraints = false
        card.addSubview(stack)

        NSLayoutConstraint.activate([
            card.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            card.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            card.leadingAnchor.constraint(greaterThanOrEqualTo: view.leadingAnchor, constant: 24),
            card.trailingAnchor.constraint(lessThanOrEqualTo: view.trailingAnchor, constant: -24),
            card.widthAnchor.constraint(equalToConstant: 340).withPriority(.defaultHigh),
            stack.topAnchor.constraint(equalTo: card.topAnchor, constant: 22),
            stack.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 20),
            stack.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -20),
            stack.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -14),
        ])
    }
}

private extension NSLayoutConstraint {
    func withPriority(_ priority: UILayoutPriority) -> NSLayoutConstraint {
        self.priority = priority
        return self
    }
}
