import Foundation
import XCTest
@testable import MenagerieKit

final class PageReaderTests: XCTestCase {
    private let url = URL(string: "https://example.com/recipes/soup")!

    private let recipePage = """
    <!doctype html><html lang="en"><head>
    <title>  Lentil   soup &amp; bread | Example </title>
    <meta property="og:title" content="Lentil soup &amp; bread">
    <meta property="og:image" content="https://example.com/soup.jpg" />
    <meta name="description" content="A weeknight soup">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="viewport" content="width=device-width">
    <meta property="og:title" content="A second og:title loses">
    <script type="application/ld+json"><!-- a comment -->{"@type":"Recipe","name":"Lentil soup"}</script>
    <script type="application/ld+json">{not json}</script>
    </head><body></body></html>
    """

    func testParsesTitleMetaAndJSONLDAsTheServerDoes() {
        let page = PageReader.parse(html: recipePage, url: url)
        XCTAssertEqual(page.title, "Lentil soup & bread")
        XCTAssertEqual(page.description, "A weeknight soup")
        XCTAssertEqual(page.meta["og:image"], "https://example.com/soup.jpg")
        XCTAssertEqual(page.meta["twitter:card"], "summary_large_image")
        // Only the families the server keeps, and the first of each.
        XCTAssertNil(page.meta["viewport"])
        XCTAssertNil(page.meta["description"])
        XCTAssertEqual(page.meta["og:title"], "Lentil soup & bread")
        // Comments stripped, malformed blocks dropped.
        XCTAssertEqual(page.jsonld, [#"{"@type":"Recipe","name":"Lentil soup"}"#])
        XCTAssertTrue(page.isEnough)
    }

    func testFallsBackToTheTitleTagAndDecodesEntities() {
        let page = PageReader.parse(html: "<title>\n Caf&#233; &#x2014; menu&nbsp;</title>", url: url)
        XCTAssertEqual(page.title, "Café — menu")
        XCTAssertNil(page.description)
        // A title alone is not enough to skip the server's own fetch.
        XCTAssertFalse(page.isEnough)
        XCTAssertEqual(PageReader.decodeEntities("&amp;lt;"), "&lt;")
    }

    func testKnowsAWallFromAPage() {
        for title in ["Just a moment...", "Attention Required! | Cloudflare", "Access Denied", "Amazon.com", "404 Not Found"] {
            XCTAssertTrue(PageReader.isWalled(title), title)
        }
        for title in ["Amazon.com: Stovetop Kettle", "Lentil soup", "Pleased to meet you"] {
            XCTAssertFalse(PageReader.isWalled(title), title)
        }
    }

    func testFollowsShortenersAndSameSiteRedirectsOnly() {
        let to = { (s: String) in URL(string: s)! }
        XCTAssertTrue(PageReader.follows(from: to("https://t.co/abc"), to: to("https://news.example.org/story")))
        XCTAssertTrue(PageReader.follows(from: to("https://example.com/a"), to: to("https://www.example.com/a/")))
        XCTAssertTrue(PageReader.follows(from: to("https://shop.example.co.uk/x"), to: to("https://www.example.co.uk/x")))
        // A consent page or a login on another site is not the link's page.
        XCTAssertFalse(PageReader.follows(from: to("https://www.youtube.com/watch?v=1"), to: to("https://consent.google.com/m")))
        XCTAssertFalse(PageReader.follows(from: to("https://example.co.uk/x"), to: to("https://other.co.uk/x")))
        XCTAssertEqual(PageReader.siteOf("a.b.example.com"), "example.com")
        XCTAssertEqual(PageReader.siteOf("www.bbc.co.uk"), "bbc.co.uk")
    }

    func testReadsThroughTheTransportAsSafariWould() async {
        let seen = Recorder()
        let final = URL(string: "https://example.com/recipes/soup?ref=share")!
        let html = recipePage
        let transport = HTTPTransport { request in
            seen.request = request
            let response = HTTPURLResponse(url: final, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": "text/html; charset=utf-8"])!
            return (Data(html.utf8), response)
        }
        let page = await PageReader.read(URL(string: "https://bit.ly/soup")!, transport: transport)
        XCTAssertEqual(page?.url, final)
        XCTAssertEqual(page?.title, "Lentil soup & bread")
        let agent = seen.request?.value(forHTTPHeaderField: "User-Agent") ?? ""
        XCTAssertTrue(agent.contains("Safari"), agent)
        XCTAssertNotNil(seen.request?.value(forHTTPHeaderField: "Accept-Language"))
    }

    func testAsksGoogleForAPlaceAsALinkPreviewDoes() async {
        let seen = Recorder()
        let transport = HTTPTransport { request in
            seen.request = request
            let html = #"<meta content="Shukette · 4.8★(4981) · Middle Eastern restaurant" property="og:title"><meta content="https://lh3.googleusercontent.com/p/x=w800" property="og:image">"#
            let response = HTTPURLResponse(url: URL(string: "https://maps.google.com/?q=Shukette&ftid=0x1:0x2")!, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": "text/html"])!
            return (Data(html.utf8), response)
        }
        let page = await PageReader.read(URL(string: "https://maps.app.goo.gl/TMdWtF6Rg1BwnHx27?g_st=ic")!, transport: transport)
        XCTAssertEqual(page?.title, "Shukette · 4.8★(4981) · Middle Eastern restaurant")
        XCTAssertEqual(page?.meta["og:image"], "https://lh3.googleusercontent.com/p/x=w800")
        XCTAssertTrue(seen.request?.value(forHTTPHeaderField: "User-Agent")?.contains("facebookexternalhit") == true)
        XCTAssertEqual(seen.request?.value(forHTTPHeaderField: "Accept-Language"), "en-US,en;q=0.9")
        for link in ["https://www.google.com/maps/place/Lucali/@40.68,-73.99,17z", "https://maps.google.com/?cid=1", "https://g.co/kgs/abc", "https://www.google.co.uk/search?q=x&kgmid=/g/1"] {
            XCTAssertTrue(PageReader.isGooglePlaceLink(URL(string: link)!), link)
        }
        for link in ["https://www.google.com/", "https://example.com/maps", "https://goo.gl/other"] {
            XCTAssertFalse(PageReader.isGooglePlaceLink(URL(string: link)!), link)
        }
    }

    func testReadsNothingFromAWallAnErrorOrAnotherSite() async {
        func page(_ status: Int, _ html: String, at landed: String = "https://example.com/a", type: String = "text/html") async -> PageRead? {
            let transport = HTTPTransport { _ in
                (Data(html.utf8), HTTPURLResponse(url: URL(string: landed)!, statusCode: status, httpVersion: nil, headerFields: ["Content-Type": type])!)
            }
            return await PageReader.read(URL(string: "https://example.com/a")!, transport: transport)
        }
        let walled = await page(200, "<title>Just a moment...</title>")
        let missing = await page(404, recipePage)
        let elsewhere = await page(200, recipePage, at: "https://consent.other.com/")
        let image = await page(200, "GIF89a", type: "image/gif")
        let fine = await page(200, recipePage)
        XCTAssertNil(walled)
        XCTAssertNil(missing)
        XCTAssertNil(elsewhere)
        XCTAssertNil(image)
        XCTAssertNotNil(fine)
        let ftp = await PageReader.read(URL(string: "ftp://example.com/a")!, transport: HTTPTransport { _ in throw APIError.notHTTP })
        XCTAssertNil(ftp)
    }

    func testDecodesTheCharsetTheServerNames() {
        let latin1 = "<title>Crème brûlée</title>".data(using: .isoLatin1)!
        let page = PageReader.parse(html: PageReader.decode(latin1, encodingName: "iso-8859-1"), url: url)
        XCTAssertEqual(page.title, "Crème brûlée")
    }
}

private final class Recorder: @unchecked Sendable {
    var request: URLRequest?
}
