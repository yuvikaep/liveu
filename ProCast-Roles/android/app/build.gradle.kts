plugins { id("com.android.application") version "8.7.3" }
android {
    namespace = "net.procast.studio"
    compileSdk = 35
    defaultConfig {
        applicationId = "net.procast.studio"
        minSdk = 34
        targetSdk = 35
        versionCode = 11
        versionName = "0.5.6"
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
}
