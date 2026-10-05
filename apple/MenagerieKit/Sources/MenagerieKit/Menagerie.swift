import Foundation

/// The identities every target shares. Changing one orphans every install.
public enum Menagerie {
    public static let origin = URL(string: "https://menagerie.fyi")!
    public static let appGroup = "group.com.artifact.menagerie"
    /// The keychain-access-groups entry, without the team prefix the
    /// entitlement adds at signing time.
    public static let keychainGroup = "com.artifact.menagerie"
    /// The app's own scheme; the extensions use it to ask the app to sign in.
    public static let scheme = "menagerie"

    public static func entityURL(_ id: String) -> URL {
        origin.appendingPathComponent("e").appendingPathComponent(id)
    }

    public static func collectionURL(_ id: String) -> URL {
        origin.appendingPathComponent("c").appendingPathComponent(id)
    }
}
