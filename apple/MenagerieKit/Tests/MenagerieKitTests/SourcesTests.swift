import XCTest
@testable import MenagerieKit

// The port of the web's aggregateSources (plans/55); the first case is
// worker/tests/link-previews.test.ts's, so the two stay in step.

final class SourcesTests: XCTestCase {
    private let wiki = "https://en.wikipedia.org/wiki/Hardy_Coffee"
    private let site = "https://hardycoffee.example/"
    private let extract = "Hardy Coffee is a coffee roaster in Omaha, Nebraska."

    private func placeBody(_ extra: [String: Any] = [:]) -> String {
        var body: [String: Any] = ["@context": "https://schema.org", "@type": "Place", "name": "Hardy Coffee Co.",
                                   "address": "1031 Jones St, Omaha, NE 68102, USA", "additionalType": "coffee_shop"]
        body.merge(extra) { $1 }
        return String(data: try! JSONSerialization.data(withJSONObject: body), encoding: .utf8)!
    }

    private func anchor(_ kind: String, _ url: String = "https://x.example/", domain: String = "x.example", siteName: String? = nil,
                        description: String? = nil, rating: Double? = nil, count: Int? = nil) -> Anchor {
        Anchor(url: url, kind: kind, domain: domain, siteName: siteName, description: description,
               rating: rating, ratingCount: count, readAt: "2026-11-02T00:00:00Z")
    }

    func testGathersTheSourcesIntoOneViewThatSaysWhereEachPartCameFrom() {
        let got = Sources.aggregate(subtype: "Place", body: placeBody(["telephone": "+1 402-934-7450", "url": site]), anchors: [
            anchor("google-maps", "https://maps.google.com/?cid=1", domain: "maps.google.com", siteName: "Google Maps",
                   description: "Coffee shop · 1031 Jones St", rating: 4.7, count: 812),
            anchor("yelp", "https://www.yelp.com/biz/hardy", domain: "yelp.com", siteName: "Yelp",
                   description: "Specialties: espresso.", rating: 4.5, count: 120),
            anchor("wikipedia", wiki, domain: "en.wikipedia.org", siteName: "Wikipedia", description: extract),
            anchor("web", site, domain: "hardycoffee.example", siteName: "Hardy Coffee", description: "A small batch roaster and bakery."),
        ])
        XCTAssertEqual(got.about, About(text: extract, site: "Wikipedia", url: wiki))
        XCTAssertEqual(got.ratings.map { "\($0.site) \($0.rating) \($0.count ?? 0) \($0.scale)" }, ["Google Maps 4.7 812 5", "Yelp 4.5 120 5"])
        XCTAssertEqual(got.facts.map { [$0.label, $0.value] }, [
            ["Category", "Coffee shop"], ["Address", "1031 Jones St, Omaha, NE 68102, USA"],
            ["Phone", "+1 402-934-7450"], ["Website", "hardycoffee.example"],
        ])
        XCTAssertEqual(got.facts[0].site, "Google Maps")
        XCTAssertEqual(got.facts[1].href, "https://maps.google.com/?cid=1")
        XCTAssertEqual(got.facts[2].href, "tel:+14029347450")
    }

    func testAboutTakesTheFirstLongEnoughDescriptionInSourceOrder() {
        let long = String(repeating: "a", count: 40)
        let got = Sources.aggregate(subtype: nil, body: nil, anchors: [
            anchor("imdb", "https://imdb.com/1", description: "IMDb " + long),
            anchor("web", "https://own.example/", description: "short"),
            anchor("yelp", "https://yelp.com/1", description: "Yelp " + long),
            anchor("google-maps", "https://maps.google.com/1", description: "Maps " + long),
        ])
        XCTAssertEqual(got.about?.url, "https://yelp.com/1")
        XCTAssertNil(Sources.aggregate(subtype: nil, body: nil, anchors: [anchor("web", description: String(long.dropFirst()))]).about)
    }

    func testFilmsShowIMDbOnItsOwnScaleAndItsRuntime() {
        let got = Sources.aggregate(subtype: "Movie", body: "{}", anchors: [
            anchor("imdb", "https://www.imdb.com/title/tt0111161/", domain: "imdb.com", siteName: "IMDb", description: "2h 22m | R", rating: 9.3, count: 3_000_000),
        ])
        XCTAssertEqual(got.ratings.first?.scale, 10)
        XCTAssertEqual(got.ratings.first?.stars, "9.3/10")
        XCTAssertEqual(got.facts, [Fact(label: "Runtime", value: "2h 22m | R", site: "IMDb")])
        XCTAssertNil(got.about)
    }

    func testPlacesFallBackToTheirOwnTypeAndAddressParts() {
        let body = #"{"additionalType":"ice_cream_shop","address":{"streetAddress":"1 Main St","addressLocality":"Stowe","addressRegion":" ","postalCode":"05672"},"url":"https://www.scoops.example/menu"}"#
        let got = Sources.aggregate(subtype: "Place", body: body, anchors: [])
        XCTAssertEqual(got.facts, [
            Fact(label: "Category", value: "Ice cream shop"),
            Fact(label: "Address", value: "1 Main St, Stowe, 05672"),
            Fact(label: "Website", value: "scoops.example", href: "https://www.scoops.example/menu"),
        ])
        // Maps' head with a number in it is an address, not a category.
        let maps = anchor("google-maps", "https://maps.google.com/2", description: "210 Vermont Rte 100")
        XCTAssertEqual(Sources.aggregate(subtype: "Place", body: body, anchors: [maps]).facts.first?.value, "Ice cream shop")
        // A web page's url is the page itself, not a website fact.
        XCTAssertTrue(Sources.aggregate(subtype: "WebPage", body: #"{"url":"https://a.example/"}"#, anchors: []).isEmpty)
    }

    func testCardsTakeTheirPicturesRatio() {
        func shape(_ w: Int?, _ h: Int?, grid: Bool = false) -> PictureShape {
            Anchor(url: "u", kind: "web", domain: "d", imageWidth: w, imageHeight: h, imageGrid: grid ? ImageGrid(rows: 2, cols: 2) : nil).pictureShape
        }
        XCTAssertEqual(shape(1200, 630), PictureShape(ratio: 1.905, fit: .wide))
        XCTAssertEqual(shape(nil, nil), PictureShape(ratio: 1.91, fit: .wide))
        XCTAssertEqual(shape(2000, 500), PictureShape(ratio: 1.91, fit: .wide))
        XCTAssertEqual(shape(1200, 1000), PictureShape(ratio: 1.2, fit: .wide))
        XCTAssertEqual(shape(500, 500), PictureShape(ratio: 1, fit: .wide))
        XCTAssertEqual(shape(900, 1000), PictureShape(ratio: 0.9, fit: .tall))
        XCTAssertEqual(shape(400, 600), PictureShape(ratio: 0.8, fit: .tall))
        XCTAssertEqual(shape(600, 400, grid: true), PictureShape(ratio: 1.5, fit: .whole))
        XCTAssertEqual(Anchor(url: "u", kind: "web", domain: "yelp.com", siteName: "yelp.com").site, "yelp.com")
        XCTAssertEqual(Anchor(url: "u", kind: "web", domain: "yelp.com", siteName: "Yelp").site, "Yelp")
    }

    func testListAnchorsDecodes() async throws {
        let server = RecordingTransport([(("GET", "/api/entities/01J9Q7A1B2C3D4E5F6G7H8J9KA/anchors"), 200, try fixture("anchors"))])
        let api = MenagerieAPI(tokens: FixedTokens(), transport: server.transport)
        let read = try await api.anchors(of: "01J9Q7A1B2C3D4E5F6G7H8J9KA")
        XCTAssertTrue(read.syncing)
        XCTAssertEqual(read.anchors.map(\.kind), ["google-maps", "google-kg"])
        XCTAssertEqual(read.anchors[0].siteName, "Google Maps")
        XCTAssertEqual(read.anchors[0].ratingCount, 812)
        XCTAssertEqual(read.anchors[1].imageGrid, ImageGrid(rows: 2, cols: 2))
        XCTAssertTrue(read.anchors[1].removable)
    }
}
