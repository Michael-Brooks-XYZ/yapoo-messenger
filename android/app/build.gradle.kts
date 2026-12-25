import java.io.File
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

val envKeystorePath = System.getenv("YAPOO_KEYSTORE_PATH")?.trim().orEmpty()
val envKeystorePassword = System.getenv("YAPOO_KEYSTORE_PASSWORD")?.trim().orEmpty()
val envKeyAlias = System.getenv("YAPOO_KEY_ALIAS")?.trim().orEmpty()
val envKeyPassword = System.getenv("YAPOO_KEY_PASSWORD")?.trim().orEmpty()
val hasReleaseSigning = envKeystorePath.isNotEmpty() && File(envKeystorePath).exists() &&
    envKeystorePassword.isNotEmpty() && envKeyAlias.isNotEmpty() && envKeyPassword.isNotEmpty()

android {
    namespace = "com.yapoomessenger.app"
    compileSdk = 35

    buildFeatures {
        buildConfig = true
    }

    defaultConfig {
        applicationId = "com.yapoomessenger.app"
        minSdk = 24
        targetSdk = 35
        versionCode = 4
        versionName = "1.3.0"

        buildConfigField("String", "OFFICIAL_APP_URL", "\"$appUrlProp\"")
        buildConfigField("String", "GITHUB_REPO", "\"Michael-Brooks-XYZ/yapoo-messenger\"")

        manifestPlaceholders["appUrl"] = appUrlProp
        manifestPlaceholders["appHost"] = appHost
        manifestPlaceholders["appScheme"] = appScheme
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = File(envKeystorePath)
                storePassword = envKeystorePassword
                keyAlias = envKeyAlias
                keyPassword = envKeyPassword
            }
        }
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
            signingConfig = if (hasReleaseSigning) {
                signingConfigs.getByName("release")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation(platform("org.jetbrains.kotlin:kotlin-bom:1.8.22"))
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.browser:browser:1.8.0")
    implementation("androidx.core:core:1.13.1")
}
