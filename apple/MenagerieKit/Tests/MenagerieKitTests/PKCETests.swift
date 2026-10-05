import XCTest
@testable import MenagerieKit

final class PKCETests: XCTestCase {
    func testChallengeMatchesRFC7636AppendixB() {
        let pkce = PKCE(verifier: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")
        XCTAssertEqual(pkce.challenge, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
    }

    func testGeneratedVerifierIsURLSafeAndLongEnough() {
        let pkce = PKCE()
        XCTAssertEqual(pkce.verifier.count, 43)
        XCTAssertNil(pkce.verifier.rangeOfCharacter(from: CharacterSet(charactersIn: "+/=")))
        XCTAssertNotEqual(pkce.verifier, PKCE().verifier)
    }

    func testStateIsUnguessable() {
        XCTAssertNotEqual(PKCE.randomState(), PKCE.randomState())
        XCTAssertGreaterThanOrEqual(PKCE.randomState().count, 22)
    }
}
