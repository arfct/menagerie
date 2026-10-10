import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// What the phone read of a linked page: the same fields Safari's
/// preprocessing script reads, for links shared from Messages, Mail, or any
/// app that hands over a bare URL. The server merges them with its own fetch
/// (`snapshotFromPage`), so a page that walls off the Worker still saves with
/// its title, image, and structured data.
public struct PageRead: Sendable, Equatable {
    /// Where the page ended up after redirects.
    public var url: URL
    public var title: String?
    public var description: String?
    /// Open Graph and the other meta families the server keeps (og:, twitter:, product:, …).
    public var meta: [String: String]
    /// Each JSON-LD block as text, comments stripped, malformed ones dropped.
    public var jsonld: [String]

    public init(url: URL, title: String? = nil, description: String? = nil, meta: [String: String] = [:], jsonld: [String] = []) {
        self.url = url
        self.title = title
        self.description = description
        self.meta = meta
        self.jsonld = jsonld
    }

    /// A title and either structured data or an image: as much as the server
    /// asks of a host's page before it skips its own fetch.
    public var isEnough: Bool {
        title != nil && (!jsonld.isEmpty || PageReader.imageKeys.contains { meta[$0] != nil })
    }
}

public enum PageReader {
    /// The most of a page read, in bytes. The meta tags sit in the head and
    /// JSON-LD usually near it; past this the rest is not worth the
    /// extension's memory.
    public static let maxBytes = 3 * 1024 * 1024

    static let imageKeys = ["og:image", "og:image:secure_url", "og:image:url", "twitter:image", "twitter:image:src"]

    /// Fetches `url` from the device and reads it, or nil when the answer is
    /// an error, not HTML, a bot wall, or a page on another site than the
    /// link named (a consent or login page).
    public static func read(_ url: URL, transport: HTTPTransport = .pages()) async -> PageRead? {
        guard url.scheme == "http" || url.scheme == "https" else { return nil }
        var request = URLRequest(url: url)
        request.setValue("text/html,application/xhtml+xml;q=0.9,*/*;q=0.1", forHTTPHeaderField: "Accept")
        // Google gives a Maps page's real preview (the place's photo, its rating) only to a link-preview
        // crawler, and the server reads it in English (plans/38); every other site gets Safari.
        let preview = isGooglePlaceLink(url)
        request.setValue(preview ? "en-US,en;q=0.9" : acceptLanguage, forHTTPHeaderField: "Accept-Language")
        request.setValue(preview ? linkPreviewAgent : userAgent, forHTTPHeaderField: "User-Agent")
        guard let (data, response) = try? await transport.send(request),
              (200..<300).contains(response.statusCode),
              isHTML(response.value(forHTTPHeaderField: "Content-Type")) else { return nil }
        let final = response.url ?? url
        guard follows(from: url, to: final) else { return nil }
        let page = parse(html: decode(data.prefix(maxBytes), encodingName: response.textEncodingName), url: final)
        if let title = page.title, isWalled(title) { return nil }
        return page
    }

    /// Reads a page's HTML without a DOM, as the server's `snapshotFromHtml` does.
    public static func parse(html: String, url: URL) -> PageRead {
        var tags: [String: String] = [:]
        for attrs in matches(metaPattern, in: html) {
            guard let name = first(namePattern, in: attrs)?.lowercased(),
                  let content = first(contentPattern, in: attrs),
                  tags[name] == nil else { continue }
            tags[name] = decodeEntities(content)
        }
        var meta: [String: String] = [:]
        for (key, value) in tags where first(keptPattern, in: key) != nil { meta[key] = value }

        let jsonld = matches(jsonLdPattern, in: html).compactMap { block -> String? in
            let text = replace(commentPattern, in: block, with: "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard let data = text.data(using: .utf8), (try? JSONSerialization.jsonObject(with: data)) != nil else { return nil }
            return text
        }

        let titleTag = first(titlePattern, in: html).map {
            replace(spacePattern, in: decodeEntities($0), with: " ").trimmingCharacters(in: .whitespacesAndNewlines)
        }
        let title = [tags["og:title"], tags["twitter:title"], titleTag].compactMap { $0 }.first { !$0.isEmpty }
        let description = [tags["og:description"], tags["twitter:description"], tags["description"]].compactMap { $0 }.first { !$0.isEmpty }
        return PageRead(url: url, title: title, description: description, meta: meta, jsonld: jsonld)
    }

    /// An interstitial in front of the page, not the page. The server's list,
    /// except that a title starting "Amazon.com" is only a wall when it is the
    /// whole title: "Amazon.com: Kettle" is the product.
    public static func isWalled(_ title: String) -> Bool {
        let t = title.trimmingCharacters(in: .whitespacesAndNewlines)
        return first(wallPattern, in: t) != nil || first(amazonWallPattern, in: t) != nil
    }

    /// Whether a redirect from `original` to `final` still names the same
    /// thing: the same site, or any site when `original` is a link shortener.
    /// A cross-site landing is a consent page, a login, or an app store, and
    /// its title is not the link's.
    public static func follows(from original: URL, to final: URL) -> Bool {
        guard let a = original.host?.lowercased(), let b = final.host?.lowercased() else { return false }
        return siteOf(a) == siteOf(b) || shorteners.contains(a) || shorteners.contains(siteOf(a))
    }

    /// The registrable part of a host, near enough: the last two labels,
    /// three under a short second level (co.uk, com.au). As the server's `siteOf`.
    public static func siteOf(_ host: String) -> String {
        let labels = host.split(separator: ".").map(String.init)
        guard labels.count > 2 else { return host }
        let secondLevel = labels[labels.count - 2]
        let keep = secondLevel.count <= 3 && labels.last!.count == 2 ? 3 : 2
        return labels.suffix(keep).joined(separator: ".")
    }

    /// Hosts whose whole job is to redirect somewhere else.
    static let shorteners: Set<String> = [
        "t.co", "bit.ly", "bitly.com", "tinyurl.com", "goo.gl", "g.co", "ow.ly", "buff.ly", "lnkd.in",
        "amzn.to", "amzn.eu", "a.co", "spoti.fi", "apple.co", "fb.me", "instagr.am", "trib.al", "dlvr.it",
        "is.gd", "rb.gy", "shorturl.at", "cutt.ly", "tiny.cc", "share.google", "maps.app.goo.gl", "pin.it",
        "redd.it", "youtu.be", "flic.kr", "wp.me", "nyti.ms", "bbc.in", "on.wsj.com", "reut.rs", "linktr.ee",
    ]

    // MARK: - Request

    /// Safari's form on this OS: the request is the person's own phone opening
    /// a link they were sent, and sites answer Safari with the page.
    static var userAgent: String {
        let v = ProcessInfo.processInfo.operatingSystemVersion
        let os = "\(v.majorVersion)_\(v.minorVersion)"
        #if os(iOS)
        return "Mozilla/5.0 (iPhone; CPU iPhone OS \(os) like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/\(v.majorVersion).0 Mobile/15E148 Safari/604.1"
        #else
        return "Mozilla/5.0 (Macintosh; Intel Mac OS X \(os)) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/\(v.majorVersion).0 Safari/605.1.15"
        #endif
    }

    /// The request a link preview makes, as Messages does: the one Google answers with a place's own preview.
    static let linkPreviewAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0"

    /// A Google Maps or Search link for a place, short or long.
    public static func isGooglePlaceLink(_ url: URL) -> Bool {
        guard let host = url.host?.lowercased() else { return false }
        if host == "maps.app.goo.gl" || host == "share.google" { return true }
        if host == "goo.gl" { return url.path.hasPrefix("/maps") }
        if host == "g.co" { return url.path.hasPrefix("/kgs/") || url.path.hasPrefix("/maps/") }
        let google = first(googleHostPattern, in: host) != nil
        return google && (host.hasPrefix("maps.") || url.path.hasPrefix("/maps") || url.path == "/search")
    }

    private static let googleHostPattern = regex(#"(^|\.)google\.(com|[a-z]{2,3}|com?\.[a-z]{2})$"#)

    static var acceptLanguage: String {
        let languages = Locale.preferredLanguages.prefix(3)
        guard !languages.isEmpty else { return "en" }
        return languages.enumerated().map { i, l in i == 0 ? l : "\(l);q=\(String(format: "%.1f", 1 - Double(i) * 0.2))" }.joined(separator: ", ")
    }

    static func isHTML(_ contentType: String?) -> Bool {
        guard let type = contentType?.lowercased() else { return true }
        return type.contains("text/html") || type.contains("application/xhtml")
    }

    static func decode(_ data: Data, encodingName: String?) -> String {
        if let name = encodingName {
            let cf = CFStringConvertIANACharSetNameToEncoding(name as CFString)
            if cf != kCFStringEncodingInvalidId,
               let text = String(data: data, encoding: String.Encoding(rawValue: CFStringConvertEncodingToNSStringEncoding(cf))) {
                return text
            }
        }
        return String(data: data, encoding: .utf8) ?? String(decoding: data, as: UTF8.self)
    }

    // MARK: - Patterns, as the server's html.ts

    private static let metaPattern = regex(#"<meta\s+([^>]+?)\s*/?>"#)
    private static let namePattern = regex(#"(?:property|name|itemprop)\s*=\s*["']([^"']+)["']"#)
    private static let contentPattern = regex(#"content\s*=\s*["']([^"']*)["']"#)
    private static let keptPattern = regex(#"^(og|twitter|product|article|book|music|video|profile):"#)
    private static let jsonLdPattern = regex(#"<script[^>]*type\s*=\s*["']application/ld\+json["'][^>]*>([\s\S]*?)</script>"#)
    private static let commentPattern = regex(#"<!--[\s\S]*?-->"#)
    private static let titlePattern = regex(#"<title[^>]*>([\s\S]*?)</title>"#)
    private static let spacePattern = regex(#"\s+"#)
    private static let wallPattern = regex(#"^(just a moment|attention required|access denied|robot check|are you a (robot|human)|security check|captcha|one more step|please wait|verify you are human|page not found|404)\b"#)
    private static let amazonWallPattern = regex(#"^amazon(\.com)?$"#)

    private static func regex(_ pattern: String) -> NSRegularExpression {
        // The patterns are constants; a typo should fail the tests, not ship.
        try! NSRegularExpression(pattern: pattern, options: [.caseInsensitive])
    }

    /// The first capture group of every match.
    private static func matches(_ re: NSRegularExpression, in text: String) -> [String] {
        let ns = text as NSString
        return re.matches(in: text, range: NSRange(location: 0, length: ns.length)).compactMap { m in
            m.numberOfRanges > 1 && m.range(at: 1).location != NSNotFound ? ns.substring(with: m.range(at: 1)) : nil
        }
    }

    private static func first(_ re: NSRegularExpression, in text: String) -> String? {
        let ns = text as NSString
        guard let m = re.firstMatch(in: text, range: NSRange(location: 0, length: ns.length)) else { return nil }
        let range = m.numberOfRanges > 1 && m.range(at: 1).location != NSNotFound ? m.range(at: 1) : m.range
        return ns.substring(with: range)
    }

    private static func replace(_ re: NSRegularExpression, in text: String, with template: String) -> String {
        re.stringByReplacingMatches(in: text, range: NSRange(location: 0, length: (text as NSString).length), withTemplate: template)
    }

    static func decodeEntities(_ s: String) -> String {
        var out = s
            .replacingOccurrences(of: "&lt;", with: "<").replacingOccurrences(of: "&gt;", with: ">")
            .replacingOccurrences(of: "&quot;", with: "\"").replacingOccurrences(of: "&#39;", with: "'")
            .replacingOccurrences(of: "&apos;", with: "'").replacingOccurrences(of: "&nbsp;", with: " ")
        for (pattern, radix) in [(decimalEntity, 10), (hexEntity, 16)] {
            let ns = out as NSString
            var result = ""
            var last = 0
            for m in pattern.matches(in: out, range: NSRange(location: 0, length: ns.length)) {
                result += ns.substring(with: NSRange(location: last, length: m.range.location - last))
                let digits = ns.substring(with: m.range(at: 1))
                if let code = UInt32(digits, radix: radix), let scalar = Unicode.Scalar(code) {
                    result += String(Character(scalar))
                } else {
                    result += ns.substring(with: m.range)
                }
                last = m.range.location + m.range.length
            }
            result += ns.substring(from: last)
            out = result
        }
        // Last, so "&amp;lt;" stays "&lt;" text rather than becoming "<".
        return out.replacingOccurrences(of: "&amp;", with: "&")
    }

    private static let decimalEntity = regex(#"&#(\d+);"#)
    private static let hexEntity = regex(#"&#x([0-9a-f]+);"#)
}

public extension HTTPTransport {
    /// A session for reading other sites' pages: no cookies kept or sent, no
    /// cache, and a short timeout, because the share sheet waits on it.
    static func pages(timeout: TimeInterval = 4) -> HTTPTransport {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.urlCache = nil
        configuration.timeoutIntervalForRequest = timeout
        configuration.timeoutIntervalForResource = timeout
        let session = URLSession(configuration: configuration)
        return HTTPTransport { request in
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse else { throw APIError.notHTTP }
            return (data, http)
        }
    }
}
