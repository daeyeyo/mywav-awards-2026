# MYWAV Awards 2026 — Native Android App (Kotlin + Jetpack Compose)

A lightweight, fluid native Android client for **MYWAV Awards 2026** (Malaysian WAV Community), synced directly with the same Supabase backend used by the Next.js web app.

## Features Synced with the Website
- **Discord OAuth2 Login** via Chrome Custom Tabs + deep link (`mywavawards://auth/callback`) with automatic `server_members` verification and `ADMIN_DISCORD_IDS` admin badge/tools.
- **3-Phase Flow & Malaysia Time (`Asia/Kuala_Lumpur`, UTC+8)**:
  - **Phase 1 · Nominates**: Up to 3 equal-weight picks per category (2 normalized `min_id_max_id` pairs for Best Duo), duplicate blocking, debounced member search with stale-request cancellation, editable anytime until Phase 1 closes (no daily reset).
  - **Phase 2 · Voting**: Daily ballot reset at `00:00 MYT` on admin-approved finalists (`is_approved = true`), respecting live vs. blind `%` settings, plus a native **Share PNG Receipt to Discord** VIP pass generator.
  - **Phase 3 · The Ceremony**: Approved finalists showcase with high-res Discord avatars and admin links to `/live` and `/admin`.

---

## 1. Required Supabase Redirect URL Setup
Before signing in from the Android app, add the Android deep link to Supabase:
1. Open **Supabase Dashboard → Authentication → URL Configuration → Redirect URLs**.
2. Click **Add URL** and enter:
   ```
   mywavawards://auth/callback
   ```
3. Save changes.

---

## 2. Configuration (`BuildConfig`)
`android/app/build.gradle.kts` automatically reads `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `ADMIN_DISCORD_IDS`, and `NEXT_PUBLIC_SITE_URL` from `../.env.local` (or `android/local.properties`).
- If building on another machine without `.env.local`, copy [`local.properties.example`](./local.properties.example) to `android/local.properties` and fill in your Supabase URL and Anon Key.

---

## 3. How to Build the `.apk` Locally on Windows

*(JDK, Gradle, and the Android SDK were not installed on this PC, so no `.apk` binary was pre-compiled here.)*

### Option A: Android Studio (Easiest)
1. Install **Android Studio** (includes JDK 17 + Android SDK 35 automatically).
2. Open `d:\MYWAV AWARDS 2026\android` in Android Studio and let Gradle sync finish.
3. Click **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. Your installable APK will be generated at:
   ```
   d:\MYWAV AWARDS 2026\android\app\build\outputs\apk\debug\app-debug.apk
   ```

### Option B: Command Line (Gradle + JDK 17 + Android SDK)
1. Install **Eclipse Temurin JDK 17** and **Android SDK Platform 35 / Build-Tools 35** (set `JAVA_HOME` and `ANDROID_HOME`).
2. Install **Gradle 8.11+** (or generate wrapper with `gradle wrapper`).
3. Run:
   ```powershell
   cd "d:\MYWAV AWARDS 2026\android"
   gradle assembleDebug
   ```
4. Install onto an Android phone via USB debugging (`adb install app\build\outputs\apk\debug\app-debug.apk`) or copy `app-debug.apk` directly to your phone to install.

### Option C: Build APK in the Cloud (No Local SDK Required)
Push this repo to GitHub and add your secrets (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `ADMIN_DISCORD_IDS`, `NEXT_PUBLIC_SITE_URL`) in **Settings → Secrets → Actions**. Run the **Build MYWAV Android APK** workflow (`.github/workflows/build-android-apk.yml`) to download `MYWAV-Awards-2026-debug.apk`.
