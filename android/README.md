# android

The Android app and its share target, built with Gradle (Kotlin DSL, version catalog). Plan: [plans/14-apps-and-extensions.md](../plans/14-apps-and-extensions.md).

- `core/`: plain Kotlin JVM: the API client and models, tested without an emulator.
- `app/`: Compose UI, the `ACTION_SEND` share activity, sign-in. Package `com.artifact.menagerie`.
- `fastlane/`: `check`, `preview`, and `publish` lanes for Google Play.
- `keystore/`: upload key and Play service account, gitignored; the vault holds the originals.

```
cd android && ./gradlew :core:test :app:assembleDebug
```

CI runs the same two tasks on Linux.
