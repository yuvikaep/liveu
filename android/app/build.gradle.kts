plugins {
    id("com.android.application") version "8.7.3"
    id("org.jetbrains.kotlin.android") version "2.0.21"
}
android {
    namespace = "net.procast.studio"
    compileSdk = 35
    defaultConfig {
        applicationId = "net.procast.studio"
        minSdk = 34
        targetSdk = 35
        versionCode = 1
        versionName = "0.1"
        buildConfigField("String","STUDIO_URL","\""+providers.gradleProperty("studioUrl").getOrElse("wss://studio.example.invalid/control")+"\"")
    }
    buildFeatures { buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
}
dependencies { implementation("com.squareup.okhttp3:okhttp:4.12.0") }
