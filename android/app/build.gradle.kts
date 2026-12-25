import java.net.URI

plugins {
    id("com.android.application")
}

val appUrlProp = (project.findProperty("YAPOO_APP_URL") as String?)
    ?.trim()
    ?.ifEmpty { null }
    ?: "https://yapoo-messenger-965236109221.us-east1.run.app"

val parsedUri = URI(appUrlProp)
val appHost = parsedUri.host ?: "yapoo-messenger-965236109221.us-east1.run.app"
val appScheme = parsedUri.scheme ?: "https"

android {
    namespace = "com.yapoomessenger.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.yapoomessenger.app"
        minSdk = 24
        targetSdk = 35
        versionCode = 2
        versionName = "1.1.0"

        manifestPlaceholders["appUrl"] = appUrlProp
        manifestPlaceholders["appHost"] = appHost
        manifestPlaceholders["appScheme"] = appScheme
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            // Uses default debug signing when no custom keystore is configured so GitHub Actions can always emit an installable APK
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.5.0")
    implementation("androidx.browser:browser:1.8.0")
}
