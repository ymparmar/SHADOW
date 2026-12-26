plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}
android {
    namespace = "ai.shadow.companion"
    compileSdk = 36
    defaultConfig {
        applicationId = "ai.shadow.companion"
        minSdk = 26
        targetSdk = 36
        versionCode = 71
        versionName = "7.1.0"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}
dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
}
