import Foundation

// One view of a thing gathered from its sources (plans/55), ported from the
// web's `worker/app/lib/sources.ts`: the best description, every rating side
// by side on its own scale, and the facts its data holds, each part saying
// which source it came from. Sources disagree; the view never averages them,
// it picks by kind and names the pick. Keep the two in step.

public struct About: Sendable, Equatable {
    public var text: String
    public var site: String
    public var url: String
}

public struct Rating: Sendable, Equatable {
    public var site: String
    public var url: String
    public var rating: Double
    public var count: Int?
    /// The source's own top score: IMDb rates out of 10, the rest out of 5.
    public var scale: Int
}

public struct Fact: Sendable, Equatable {
    public var label: String
    public var value: String
    public var href: String?
    /// The source the fact came from, when it isn't the thing's own data.
    public var site: String?
}

public struct Sources: Sendable, Equatable {
    public var about: About?
    public var ratings: [Rating]
    public var facts: [Fact]

    public var isEmpty: Bool { about == nil && ratings.isEmpty && facts.isEmpty }

    /// Which source's words describe a thing best, first to last, for an answer without `about_rank`. Maps gives a category and an address, not a description.
    static let aboutOrder = ["wikipedia", "google-kg", "openlibrary", "web", "yelp", "imdb"]

    /// The view gathered from `anchors` for the thing whose `subtype` and JSON `body` are given.
    public static func aggregate(subtype: String?, body: String?, anchors: [Anchor]) -> Sources {
        let body = bodyOf(body)
        // A description says something only past a line: IMDb's "2h 22m | R" and Maps' "Bakery · 210 Vermont Rte 100" don't.
        // Lengths count UTF-16 units, as the web does.
        // A link no known source recognizes is shown, marked, but never speaks for the thing (plans/56).
        let anchors = anchors.filter(\.isCanonical)
        let pick = anchors.enumerated()
            .filter { _, a in (a.description?.utf16.count ?? 0) >= 40 && a.aboutOrderRank != nil }
            .min { l, r in
                let (li, ri) = (l.element.aboutOrderRank!, r.element.aboutOrderRank!)
                return li != ri ? li < ri : l.offset < r.offset
            }?.element
        let about = pick.map { About(text: $0.description!, site: $0.site, url: $0.url) }

        let ratings = anchors.compactMap { a -> Rating? in
            guard let rating = a.rating else { return nil }
            return Rating(site: a.site, url: a.url, rating: rating, count: a.ratingCount, scale: a.scale)
        }

        var facts: [Fact] = []
        let maps = anchors.first { $0.kind == "google-maps" }
        if subtype == "Place" || maps != nil {
            // Google's category reads as people say it ("Coffee shop"); the thing's own type is the fallback.
            let head = maps?.description?.components(separatedBy: " · ").first?.trimmingCharacters(in: .whitespacesAndNewlines)
            if let head, !head.isEmpty, head.range(of: #"\d"#, options: .regularExpression) == nil {
                facts.append(Fact(label: "Category", value: head, site: maps!.site))
            } else if let type = body["additionalType"] as? String {
                facts.append(Fact(label: "Category", value: humanize(type)))
            }
            if let address = addressOf(body["address"]) {
                facts.append(Fact(label: "Address", value: address, href: maps?.url))
            }
        }
        if let phone = body["telephone"] as? String, !phone.trimmed.isEmpty {
            let digits = phone.replacingOccurrences(of: #"[^+\d]"#, with: "", options: .regularExpression)
            facts.append(Fact(label: "Phone", value: phone.trimmed, href: "tel:\(digits)"))
        }
        if let url = body["url"] as? String, url.range(of: #"^https?://"#, options: .regularExpression) != nil, subtype != "WebPage" {
            facts.append(Fact(label: "Website", value: hostOf(url), href: url))
        }
        if let imdb = anchors.first(where: { $0.kind == "imdb" && !($0.description ?? "").isEmpty && $0.description!.utf16.count < 40 }) {
            facts.append(Fact(label: "Runtime", value: imdb.description!, site: imdb.site))
        }
        return Sources(about: about, ratings: ratings, facts: facts)
    }

    static func humanize(_ s: String) -> String {
        let t = s.replacingOccurrences(of: "_", with: " ").trimmed
        guard let first = t.first else { return t }
        return first.uppercased() + t.dropFirst()
    }

    static func bodyOf(_ body: String?) -> [String: Any] {
        guard let data = body?.data(using: .utf8),
              let object = try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed]) as? [String: Any]
        else { return [:] }
        return object
    }

    static func addressOf(_ a: Any?) -> String? {
        if let s = a as? String { return s.trimmed.isEmpty ? nil : s.trimmed }
        if let o = a as? [String: Any] {
            let parts = ["streetAddress", "addressLocality", "addressRegion", "postalCode", "addressCountry"]
                .compactMap { o[$0] as? String }
                .filter { !$0.trimmed.isEmpty }
            return parts.isEmpty ? nil : parts.joined(separator: ", ")
        }
        return nil
    }

    static func hostOf(_ url: String) -> String {
        guard let host = URL(string: url)?.host, !host.isEmpty else { return url }
        return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
    }
}

extension Anchor {
    /// The site as it names itself, unless that's only its domain again.
    public var site: String {
        if let siteName, siteName.lowercased() != domain { return siteName }
        return domain
    }

    /// The top of the source's rating scale, as the answer gives it; for an older answer, 10 for IMDb and 5 for the rest.
    public var scale: Int { ratingScale ?? (kind == "imdb" ? 10 : 5) }

    /// Whether a known source recognizes the link (plans/56).
    public var isCanonical: Bool { canonical ?? true }

    /// Where its description ranks for "About", lowest first, as the answer gives it or by the older fixed order; nil when it never describes the thing.
    var aboutOrderRank: Int? {
        if let aboutRank { return aboutRank }
        if let i = Sources.aboutOrder.firstIndex(of: kind) { return i * 10 }
        return nil
    }

    /// The picture's shape in a card: its own ratio, held between portrait (4:5) and the link
    /// shape (1.91:1) and cropped past either, and a grid of pictures shown whole at its own
    /// shape. Without a known size it takes the link shape.
    public var pictureShape: PictureShape {
        if imageGrid != nil {
            if let w = imageWidth, let h = imageHeight, w > 0, h > 0 { return PictureShape(ratio: Double(w) / Double(h), fit: .whole) }
            return PictureShape(ratio: 1, fit: .whole)
        }
        guard let w = imageWidth, let h = imageHeight, w > 0, h > 0 else { return PictureShape(ratio: 1.91, fit: .wide) }
        let r = min(1.91, max(0.8, Double(w) / Double(h)))
        return PictureShape(ratio: (r * 1000).rounded() / 1000, fit: r < 1 ? .tall : .wide)
    }
}

public struct PictureShape: Sendable, Equatable {
    public enum Fit: Sendable { case wide, tall, whole }
    /// Width over height.
    public var ratio: Double
    /// `wide` crops centred, `tall` crops from the top, `whole` never crops.
    public var fit: Fit
}

extension Rating {
    /// "4.7★" on a five-point scale, "9.3/10" on IMDb's.
    public var stars: String { Self.stars(rating, scale: scale) }

    public static func stars(_ rating: Double, scale: Int) -> String {
        let r = String(format: "%.1f", rating)
        return scale == 10 ? "\(r)/10" : "\(r)★"
    }
}

private extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}
