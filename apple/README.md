# apple

The iOS app and its two extensions, generated with XcodeGen from `project.yml` (the `.xcodeproj` is not committed). Plan: [plans/14-apps-and-extensions.md](../plans/14-apps-and-extensions.md).

| Target | Kind | Bundle id |
| --- | --- | --- |
| `Menagerie/` | app: sign in, open the site, host the extensions | `com.artifact.menagerie` |
| `MenagerieShare/` | share extension: the share sheet's "Save to Menagerie" | `com.artifact.menagerie.share` |
| `MenagerieSafari/` | Safari web extension: the `extension/` build, wrapped | `com.artifact.menagerie.safari` |
| `MenagerieKit/` | Swift package: API client, token keychain, App Group inbox | |

Team `TVA9Z8LD95`, automatic signing, App Group `group.com.artifact.menagerie`. Apple builds run on Xcode Cloud or a local Mac, never on GitHub Actions.

```
brew install xcodegen
cd apple/Menagerie && xcodegen generate && open Menagerie.xcodeproj
```
