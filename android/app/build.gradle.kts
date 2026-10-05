import java.util.Properties

// AGP 9 has built-in Kotlin; the kotlin-android plugin must not be applied.
plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

// android/keystore/ is gitignored: the upload key and its passwords are never
// committed. CI, and any clone without that directory, still produces a
// release build, an unsigned one, so every read is guarded.
val keystoreProperties = rootProject.file("keystore/keystore.properties")
    .takeIf { it.exists() }
    ?.let { file -> Properties().apply { file.inputStream().use(::load) } }

android {
    namespace = "com.artifact.menagerie"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.artifact.menagerie"
        minSdk = 31
        targetSdk = 37
        // Play rejects a versionCode it has seen; fastlane passes the next one.
        versionCode = (project.findProperty("playVersionCode") as? String)?.toIntOrNull() ?: 1
        versionName = "0.1"

        // 64-bit only: arm64 covers phones and Apple Silicon emulators, x86_64
        // covers ChromeOS, Intel emulators, and CI.
        ndk {
            abiFilters += listOf("arm64-v8a", "x86_64")
        }
    }

    signingConfigs {
        if (keystoreProperties != null) {
            create("release") {
                storeFile = rootProject.file("keystore/${keystoreProperties.getProperty("storeFile")}")
                storePassword = keystoreProperties.getProperty("storePassword")
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (keystoreProperties != null) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }
}

dependencies {
    implementation(project(":core"))

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.foundation)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.browser)
    implementation(libs.androidx.security.crypto)
}
