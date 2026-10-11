import Foundation

/// What the host hands the page: version 1 of the bridge in plans/16.
struct SharePayload: Encodable, Sendable {
    struct Image: Encodable, Sendable {
        var name: String
        var mediaType: String
        var base64: String
    }

    struct File: Encodable, Sendable {
        var name: String
        var mediaType: String
        var text: String
    }

    let version = 1
    /// What this host can do beyond version 1: "browse" shows a page inside the sheet (plans/41).
    let capabilities = ["browse"]
    var token: String?
    var url: String?
    var title: String?
    /// The page's description, when the phone read the page itself (`LinkPage`).
    var description: String?
    var text: String?
    var jsonld: [String] = []
    var og: [String: String] = [:]
    var images: [Image] = []
    var files: [File] = []

    var hasContent: Bool {
        url != nil || text != nil || !images.isEmpty || !files.isEmpty
    }

    /// The JavaScript that delivers this payload to the page.
    func receiveScript() throws -> String {
        let json = String(decoding: try Self.encoder.encode(self), as: UTF8.self)
        return "window.menagerie.receive(\(json))"
    }

    // The contract spells keys in snake case (media_type).
    private static let encoder: JSONEncoder = {
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
        return encoder
    }()
}

/// What the page posts through the `menagerie` message handler.
enum PageMessage {
    case ready
    case signin
    case done
    case open(URL)
    /// Show a page inside the sheet (plans/41).
    case browse(URL)
    case cancel
    case error(String)

    init?(body: Any) {
        guard let dict = body as? [String: Any], let type = dict["type"] as? String else { return nil }
        switch type {
        case "ready": self = .ready
        case "signin": self = .signin
        case "done": self = .done
        case "cancel": self = .cancel
        case "open":
            guard let string = dict["url"] as? String, let url = URL(string: string) else { return nil }
            self = .open(url)
        case "browse":
            guard let string = dict["url"] as? String, let url = URL(string: string), BrowseViewController.browsable(url) else { return nil }
            self = .browse(url)
        case "error":
            self = .error(dict["message"] as? String ?? "Menagerie could not save that.")
        default:
            return nil
        }
    }
}
