import XCTest
@testable import MenagerieKit

final class DesignTokensTests: XCTestCase {
    func testTokensMatchTheWebsitesStylesheet() throws {
        let root = URL(fileURLWithPath: #filePath).pathComponents.dropLast(5).joined(separator: "/")
        let css = try String(contentsOfFile: root + "/worker/app/app.css", encoding: .utf8)
        let light = try tokens(in: css, after: ":root {")
        let dark = try tokens(in: css, after: ":root:not([data-theme=\"light\"]) {")
        XCTAssertEqual(DesignTokens.light, light)
        XCTAssertEqual(DesignTokens.dark, light.merging(dark) { $1 })
    }

    private func tokens(in css: String, after start: String) throws -> [String: String] {
        let from = try XCTUnwrap(css.range(of: start)).upperBound
        let block = css[from..<(try XCTUnwrap(css[from...].firstIndex(of: "}")))]
        var found: [String: String] = [:]
        for match in block.matches(of: /(--(?:md-[a-z-]+|menu-surface|dialog-surface)):\s*([^;]+);/)
        where !match.1.hasPrefix("--md-shadow") {
            found[String(match.1)] = String(match.2)
        }
        return found
    }
}
