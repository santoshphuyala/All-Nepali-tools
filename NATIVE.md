# Nepali Tools for Windows and Android

The Tauri 2 apps bundle the dashboard, all 18 tools, fonts and export libraries. They do not need a web server. The web and single-file editions still work without Tauri.

## Install and use

In **Actions → Build native installers**, choose a successful run for the revision you want. Download the individual files under **Artifacts** while signed in to GitHub. Windows users need **one** installer, not both.

| File | Use |
| --- | --- |
| `Nepali-Tools-Setup-x64.exe` | Windows x64, current-user NSIS setup |
| `Nepali-Tools-x64.msi` | Windows x64, Windows Installer package |
| `Nepali-Tools-Android.apk` | Android 7.0+ (API 24+), ARM/ARM64/x86/x86-64, modern Android System WebView required |

The Windows packages are not publisher-signed. Windows may show an unknown publisher warning. Setup includes the WebView2 bootstrapper; a connection is needed if WebView2 must be installed. The Android workflow signs with a disposable **test** key; it does not create a production release or upload a signing key.

**Back up before changing apps or builds.** App storage is local to each installation. The Tauri Android app (`com.nepalitools.suite`) installs separately from the legacy Capacitor app (`com.nepalitools.app`, `NepaliTools-debug.apk`). Export a JSON backup from your previous app, copy any separately stored attachments, then use **Backup** in the new app to restore and verify your data. Different test keys cannot update one another. Do not uninstall an old build until you have a backup; uninstalling can erase local data.

### Windows controls

- Open the **monitor icon** on the dashboard to toggle **Start with Windows**. It is off by default. Enabling it starts the current user's app in the tray at sign-in, without opening a window.
- Minimize or close the window to hide it. Click the mountain icon in the notification area, or open the app again, to restore the existing window.
- Right-click the icon to show or hide the app, change startup, or **Quit Nepali Tools**. Disable startup and quit before uninstalling.

## Build from source

Use Node 22, stable Rust (1.92 or newer) and `npm ci --ignore-scripts` at the repository root. Run `npm test`. `native/prepare.js` stages only the application files into `dist/native-ui`; never point `frontendDist` at the repository. The SVG artwork in `native/` generates the Windows ICO, tray PNG and adaptive Android launcher icons at build time.

**Windows x64:** install the Visual Studio C++ build tools, Windows SDK, WebView2 and WiX/NSIS prerequisites. In PowerShell:

```powershell
npm run native:windows
./native/verify-windows.ps1
```

**Android:** use JDK 21 and the Android SDK with platform 37, build-tools 37.0.0, NDK 29.0.14206865. Set `JAVA_HOME`, `ANDROID_HOME` and `NDK_HOME`. From Bash with `keytool`, OpenSSL and `unzip` on PATH:

```sh
npm run native:android:init  # once per clean checkout
npm run native:android
bash native/sign-android.sh
```

The scripts collect verified outputs in `dist/`. The Android Studio project in `src-tauri/gen/` is generated; edit `native/MainActivity.kt` for custom activity changes. The signing step checks the signature, alignment, application ID, launcher and all four native libraries. For repeatable Android upgrades, supply a private keystore **outside** the repository using `ANDROID_KEYSTORE` (absolute file path), `ANDROID_KEY_ALIAS`, `ANDROID_STORE_PASSWORD` and optionally `ANDROID_KEY_PASSWORD` in the local environment. Keep that keystore and its passwords private and backed up. Without those settings the script generates and deletes a fresh test key.

For a new build of web-only changes, run **Build native installers** manually. Native source changes also trigger the workflow on push. Generated packages, keys, icons and build directories do not belong in source control.

## Testing the packages

**Check installed apps** runs on disposable GitHub-hosted machines. It verifies the downloaded hashes, compares the executable installed by NSIS with the MSI administrative image, and exercises `--tray`, second launch, minimize, close and restore on Windows. It also installs the APK on an Android 15 x86-64 emulator and looks for the dashboard in the WebView accessibility tree. The build workflow calls it after uploading the packages. Running the check separately uses the latest successful push build on the selected branch. These installation tests are not intended for a workstation with existing app data.
