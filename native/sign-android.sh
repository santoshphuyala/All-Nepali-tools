#!/usr/bin/env bash
# Sign the Capacitor release APK. Never place a private key in the repository.
set -euo pipefail
cd "$(dirname "$0")/.."
tools="${ANDROID_HOME:?Set ANDROID_HOME}/build-tools/${ANDROID_BUILD_TOOLS:-37.0.0}"
apk=android/app/build/outputs/apk/release/app-release-unsigned.apk
if [[ ! -s $apk ]]; then
  echo 'Expected one unsigned APK. Run npm run native:android first.' >&2
  exit 1
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
if [[ -z ${ANDROID_KEYSTORE:-} ]]; then
  echo 'Using a temporary test certificate. Future updates require a stable signing key.'
  ANDROID_KEYSTORE="$work/test.p12"
  ANDROID_KEY_ALIAS=nepali-tools-test
  ANDROID_STORE_PASSWORD=$(openssl rand -hex 24)
  export ANDROID_STORE_PASSWORD
  keytool -genkeypair -storetype PKCS12 -keystore "$ANDROID_KEYSTORE" -storepass:env ANDROID_STORE_PASSWORD \
    -alias "$ANDROID_KEY_ALIAS" -keyalg RSA -keysize 3072 -validity 10000 \
    -dname 'CN=Nepali Tools Test Build'
fi
: "${ANDROID_STORE_PASSWORD:?Set ANDROID_STORE_PASSWORD}" "${ANDROID_KEY_ALIAS:?Set ANDROID_KEY_ALIAS}"
export ANDROID_KEY_PASSWORD=${ANDROID_KEY_PASSWORD:-$ANDROID_STORE_PASSWORD}
mkdir -p dist
out=dist/Nepali-Tools-Android.apk
"$tools/zipalign" -P 16 -f 4 "$apk" "$work/aligned.apk"
"$tools/apksigner" sign --ks "$ANDROID_KEYSTORE" --ks-key-alias "$ANDROID_KEY_ALIAS" \
  --ks-pass env:ANDROID_STORE_PASSWORD --key-pass env:ANDROID_KEY_PASSWORD --out "$out" "$work/aligned.apk"
"$tools/apksigner" verify --verbose --print-certs "$out"
"$tools/zipalign" -c -P 16 4 "$out"
"$tools/aapt" dump badging "$out" > "$work/badging"
id=$(node -p "require('./capacitor.config.json').appId")
grep -F "package: name='$id'" "$work/badging"
grep -F "launchable-activity: name='$id.MainActivity'" "$work/badging"
unzip -Z1 "$out" > "$work/files"
for asset in capacitor.config.json public/index.html public/native.js public/_qa.js public/_kpost.js public/assets/xlsx.full.min.js; do
  grep -Fx "assets/$asset" "$work/files"
done
expected=$(node -p "const skip=new Set(['Nepali_Tools_All_in_One.html','sw.js','bs_calendar_2000_2199.json']);require('./native/files.js').filter(n=>n.endsWith('.html')&&!skip.has(n)).length")
actual=$(grep -cE '^assets/public/[^/]+[.]html$' "$work/files")
if [[ $actual != "$expected" ]]; then
  echo "Expected $expected HTML payloads in the APK, found $actual." >&2
  exit 1
fi
if grep -Eq '^lib/.*/libnepali_tools_lib[.]so$|^assets/public/(sw[.]js|Nepali_Tools_All_in_One[.]html)$' "$work/files"; then
  echo 'Unexpected Tauri or duplicate web payload in APK.' >&2
  exit 1
fi
unzip -p "$out" assets/public/dashboard-features.js > "$work/dashboard-features.js"
unzip -p "$out" assets/public/index.html > "$work/index.html"
for marker in rem-notify NepaliCalendar; do
  grep -Fq "$marker" "$work/dashboard-features.js" || { echo "APK is missing $marker." >&2; exit 1; }
done
grep -Fq bkshare "$work/index.html" || { echo 'APK is missing the share backup button.' >&2; exit 1; }
unzip -p "$out" 'classes*.dex' | grep -aq BiometricAuthNative || { echo 'APK is missing the fingerprint or face plugin.' >&2; exit 1; }
unzip -p "$out" assets/public/native.js | grep -Fq nepaliBiometric || { echo 'APK is missing the fingerprint or face unlock code.' >&2; exit 1; }
wc -c "$out"
sha256sum "$out"
