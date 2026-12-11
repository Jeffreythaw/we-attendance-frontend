# WE Attendance Frontend

React + Vite frontend for the WE Attendance system, now packaged for Android with Capacitor.

## Web

```bash
cd /Users/kojeffrey/we-attendance/we-attendance-frontend
npm install
npm run dev
```

Development API proxy defaults to `http://localhost:5242`.

To point the dev server at the production API:

```bash
VITE_DEV_API_TARGET=https://kjapi.gys.com.mm npm run dev
```

## Production Web Build

```bash
npm run build
```

Production builds use:

```env
VITE_API_BASE_URL=https://kjapi.gys.com.mm
```

## Android App

Capacitor Android project location:

`/Users/kojeffrey/we-attendance/we-attendance-frontend/android`

Useful commands:

```bash
npm run cap:sync
npm run android:open
```

Direct Gradle build:

```bash
cd /Users/kojeffrey/we-attendance/we-attendance-frontend/android
./gradlew assembleDebug
```

If Gradle says SDK location is missing, create `android/local.properties`:

```properties
sdk.dir=/Users/<your-user>/Library/Android/sdk
```

Then install/build from Android Studio or Gradle.

### Live web mode

`capacitor.config.json` sets `server.url` to the production web app
(`https://we-attendance-frontend.vercel.app`). The Android app loads the live
Vercel site, so every web deploy reaches workers without a new APK. Capacitor
still injects its native bridge, so Geolocation and `CapacitorHttp` keep working.

Rebuild and reinstall the APK only when native parts change (plugins,
permissions, icon, `capacitor.config.json`). Bump `versionCode` and
`versionName` in `android/app/build.gradle` each time, and sign with the same
keystore (`android/keystore.properties`, never committed) so it installs as an
update.

```bash
npm ci
npm run android:release   # signed APK: android/app/build/outputs/apk/release/
```

To go back to a bundled (offline-capable) build, remove `server.url` and
`server.cleartext` from `capacitor.config.json` and run `npm run cap:sync`.

## Mobile Notes

- Native geolocation uses Capacitor Geolocation on Android.
- Employee mobile tabs now expose `Clock`, `Schedule`, `Leave`, `History`, and `Settings`.
- Backend CORS must allow `http://localhost` and `capacitor://localhost` for native app API calls.
