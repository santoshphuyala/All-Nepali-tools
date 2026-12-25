# Nepali Tools for Android and Windows

Android uses **Capacitor 8** and Android System WebView. Windows uses **Tauri 2** and WebView2. Both package the same dashboard, 22 tools, calendar data, fonts and export libraries. They work offline without a development server. The web and single-file editions do not need either native runtime.

## Install and use

Sign in to GitHub, open **Actions → Build native installers**, select a successful run and download the individual file under **Artifacts**. Windows users need **one** installer, not both.

| File | Use |
| --- | --- |
| `Nepali-Tools-Android.apk` | Android 7.0+ (API 24+) with an up-to-date Android System WebView; one APK for ARM and x86 devices |
| `Nepali-Tools-Setup-x64.exe` | Windows x64, current-user NSIS setup |
| `Nepali-Tools-x64.msi` | Windows x64, Windows Installer package |

The Windows packages are not publisher-signed. Windows may show an unknown publisher warning. Setup includes the WebView2 bootstrapper; a connection is needed if WebView2 must be installed. The Android workflow signs with a disposable **test** key. It does not publish a production release or upload a signing key.

### Android storage and migration

The Capacitor release uses the application ID **`com.nepalitools.app`**, the same ID as the older Capacitor debug build. It can therefore update that debug installation only when both APKs have compatible signing certificates; otherwise Android will require a fresh install. The previous Tauri test app (`com.nepalitools.suite`) has a different ID and remains separate. Each installation has its own local data, and nothing is copied automatically.

1. In the old app, use **Backup → Back up as JSON** with all sections selected. Save the file outside the app. Copy FD and Office attachments separately. Prefer JSON over Excel for migration: JSON includes saved MedBox prescription files.
2. Install `Nepali-Tools-Android.apk`, open **Backup → Restore from a backup file**, select the JSON file, review the preview and restore.
3. Check your records and attachments before removing the previous app. Uninstalling clears its local data. Future CI builds signed by different test keys cannot update this APK in place; back up first.

### Android features

- **Lock-screen reminders:** open **Reminders** and choose **Turn on lock-screen reminders**. The app asks for notification permission once. It schedules one notification per reminder in the next 30 days at 09:00. Notifications are private and show generic text only; open the app for names and amounts. Scheduled notifications are restored after the phone restarts.
- **Add to calendar:** each reminder in the **Reminders** dialog has **Add to calendar**. It opens the system calendar with an all-day event; you confirm the save there. The app needs no calendar permission.
- **Fingerprint or face unlock:** when the PIN lock is on and the device supports biometrics, the lock screen offers **Use fingerprint or face** and tries it automatically. The PIN always remains available.
- **Photos:** image-only file pickers (receipts, prescriptions, certificates) offer **Take photo** or **Choose from photos**. Pickers that also accept PDFs keep the system chooser.
- **Share backup:** **Backup & restore** has **Share JSON backup**, which opens the Android share sheet.

Android exports use the system **Save** dialog. Select a folder and confirm; no general storage permission is needed. Cancelling a dashboard backup does not mark it complete. Back closes a dialog, returns from a tool or backgrounds the dashboard.

### Windows controls

- Open the **monitor icon** on the dashboard to toggle **Start with Windows**. It is off by default. Enabling it starts the current user's app in the tray at sign-in, without opening a window.
- Minimize or close the window to hide it. Click the mountain icon in the notification area, or open the app again, to restore the existing window.
- Right-click the icon to show or hide the app, change startup, or **Quit Nepali Tools**. Disable startup and quit before uninstalling.
- **Reminder alerts:** open **Reminders** and choose **Turn on desktop alerts**. Windows shows a notification for items due today or tomorrow, once each. Alerts arrive while the app runs in the tray; **Start with Windows** keeps them running after sign-in. Alerts show the item name and date, so they are not private on a shared screen.

## Build from source

Use Node 22. From the repository root, run `npm ci --ignore-scripts` and `npm test`. Both builds run `native/prepare.js` to stage the application files in `dist/native-ui`. Never point `webDir` or `frontendDist` at the repository. If you edit the shared UI, also rebuild `Nepali_Tools_All_in_One.html` with `node build_all_in_one.js` and regenerate the service-worker cache version with `node cache-version.js` (or `npm run cache-version`). `npm test` fails if it is stale.

**Android:** use JDK 21, Android SDK platform 36 and build-tools 37.0.0. Set `JAVA_HOME` and `ANDROID_HOME`. No Rust toolchain or NDK is needed. From Bash with `keytool`, OpenSSL and `unzip` on PATH:

```sh
npm run native:android      # stage the UI, sync Capacitor, assemble a shrunk release
bash native/sign-android.sh # sign and verify dist/Nepali-Tools-Android.apk
```

For a locally installable debug APK, run `npm run native:android:debug`; it builds `dist/Nepali-Tools-debug.apk` signed with Gradle's debug key. To build it on a configured GitHub runner, manually run **Actions → Build debug Android APK** and download its 14-day artifact. The Android launcher uses the mountain-at-sunrise artwork from `native/icon.svg`. For Android Studio, run `npm run native:android:sync` and open `android/`. Repeat the sync after web, plugin or Capacitor config changes. Edit the activity, `NepaliFiles` plugin and launcher resources in `android/app/src/main/`, not the generated assets. The signing script checks the APK signature, alignment, application ID, launcher, page count and shared helpers.

For repeatable Android upgrades, supply a private keystore **outside** the repository using `ANDROID_KEYSTORE` (absolute file path), `ANDROID_KEY_ALIAS`, `ANDROID_STORE_PASSWORD` and optionally `ANDROID_KEY_PASSWORD` in the local environment. For CI, store the keystore base64-encoded as the repository secret `ANDROID_KEYSTORE_BASE64` and add `ANDROID_KEY_ALIAS`, `ANDROID_STORE_PASSWORD` and `ANDROID_KEY_PASSWORD`; the workflow then signs with that key instead of a test key. Keep that keystore and its passwords private and backed up. Without those settings the script generates and deletes a fresh test key. The app version has one source: `version` in `package.json`. `android/app/build.gradle` derives both
`versionName` and `versionCode` (`major*10000 + minor*100 + patch`) from it, and CI uses the same
values, so bump that one field to publish an update. Do not edit `versionCode` by hand.

**Windows x64:** use stable Rust (1.92 or newer), Visual Studio C++ build tools, Windows SDK, WebView2 and the WiX/NSIS prerequisites. In PowerShell:

```powershell
npm run native:windows
./native/verify-windows.ps1
```

This generates the Windows ICO and tray PNG from `native/icon.svg` and collects verified installers in `dist/`.

For a new build of web-only changes, run **Build native installers** manually. Native source changes also trigger the workflow on push. Do not commit generated packages, keys or build directories.

## Testing the packages

### Automated in CI (Windows)

**Check installed apps** runs its smoke matrix on disposable Windows GitHub-hosted
machines. It verifies the downloaded hashes, compares the executable installed by
NSIS with the MSI administrative image, and exercises `--tray`, second launch,
minimize, close and restore on Windows. The build workflow calls it after uploading
the packages; run it separately to reuse the latest successful push build on the
selected branch. Do not run these installation tests on a workstation with existing
app data.

### Manual (Android emulator)

`test/installed-android.py` is **not** wired into CI: it needs a configured,
disposable Android 15 x86-64 emulator and takes a different amount of time on every
runner. When it is run, it disables Wi-Fi and mobile data, installs the APK, opens
the calendar, checks Back, cancels and then saves a JSON backup through the system
picker, reads the saved file and checks persistence after a restart. Android
emulator results are never claimed by the Windows CI job.

To run it by hand:

```sh
# An emulator named below must be running, or start one first:
#   emulator -avd nepali-tools-api35-x86_64 -no-window -no-audio &
adb devices
adb install -r dist/Nepali-Tools-Android.apk   # or the artifact from a build
python3 test/installed-android.py
```

Treat a skip as "unverified", not as a pass. Record the APK hash you tested in the
pull request when you change anything under `android/` or `native/bridge.js`.
