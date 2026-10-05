// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "MenagerieKit",
    // 17.4 is the floor for ASWebAuthenticationSession's https callback, which
    // the app uses; macOS is here so `swift test` runs on a Mac without a simulator.
    platforms: [.iOS("17.4"), .macOS(.v14)],
    products: [
        .library(name: "MenagerieKit", targets: ["MenagerieKit"]),
    ],
    targets: [
        .target(name: "MenagerieKit"),
        .testTarget(name: "MenagerieKitTests", dependencies: ["MenagerieKit"],
                    resources: [.copy("Fixtures")]),
    ]
)
