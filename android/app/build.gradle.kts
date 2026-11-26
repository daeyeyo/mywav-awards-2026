plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

fun loadEnvMap(): Map<String, String> {
    val result = mutableMapOf<String, String>()
    val candidates = listOf(
        rootProject.file("../.env.local"),
        rootProject.file("../.env"),
        rootProject.file("local.properties"),
    )
    for (file in candidates) {
        if (!file.exists()) continue
        file.readLines().forEach { line ->
            val trimmed = line.trim()
            if (trimmed.isEmpty() || trimmed.startsWith("#")) return@forEach
            val idx = trimmed.indexOf('=')
            if (idx <= 0) return@forEach
            val key = trimmed.substring(0, idx).trim()
            val value = trimmed.substring(idx + 1).trim().trim('"', '\'')
            if (key.isNotEmpty() && value.isNotEmpty()) {
                result[key] = value
            }
        }
    }
    return result
}

val envMap = loadEnvMap()

fun resolveConfig(key: String, fallback: String = ""): String {
    return (System.getenv(key) ?: envMap[key] ?: fallback)
        .replace("\\", "\\\\")
        .replace("\"", "\\\"")
}

android {
    namespace = "com.mywav.awards2026"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.mywav.awards2026"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        buildConfigField(
            "String",
            "SUPABASE_URL",
            "\"${resolveConfig("NEXT_PUBLIC_SUPABASE_URL")}\""
        )
        buildConfigField(
            "String",
            "SUPABASE_ANON_KEY",
            "\"${resolveConfig("NEXT_PUBLIC_SUPABASE_ANON_KEY")}\""
        )
        buildConfigField(
            "String",
            "ADMIN_DISCORD_IDS",
            "\"${resolveConfig("ADMIN_DISCORD_IDS")}\""
        )
        buildConfigField(
            "String",
            "SITE_URL",
            "\"${resolveConfig("NEXT_PUBLIC_SITE_URL", "https://mywav-awards-2026.vercel.app")}\""
        )
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.navigation.compose)
    implementation(libs.androidx.browser)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons.extended)
    debugImplementation(libs.androidx.compose.ui.tooling)

    implementation(platform(libs.supabase.bom))
    implementation(libs.supabase.auth.kt)
    implementation(libs.supabase.postgrest.kt)
    implementation(libs.ktor.client.okhttp)
    implementation(libs.okhttp)

    implementation(libs.coil.compose)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)
}
