pluginManagement {
    repositories {
        google()
        gradlePluginPortal()
        mavenCentral()
    }
}

dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "menagerie-android"

// `core` is plain Kotlin/JVM: the API client, the OAuth flow, and the
// models, tested in milliseconds without an emulator. Everything that
// touches Android lives in `app`.
include(":core")
include(":app")
