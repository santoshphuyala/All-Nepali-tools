#!/usr/bin/env bash
# Sign the universal release APK. Never place a private key in the repository.
set -euo pipefail
cd "$(dirname "$0")/.."
tools="${ANDROID_HOME:?Set ANDROID_HOME}/build-tools/${ANDROID_BUILD_TOOLS:-37.0.0}"
mapfile -t apks < <(find src-tauri/gen/android/app/build/outputs/apk -type f -name '*-release-unsigned.apk')
if [[ ${#apks[@]} != 1 ]]; then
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
"$tools/zipalign" -P 16 -f 4 "${apks[0]}" "$work/aligned.apk"
"$tools/apksigner" sign --ks "$ANDROID_KEYSTORE" --ks-key-alias "$ANDROID_KEY_ALIAS" \
  --ks-pass env:ANDROID_STORE_PASSWORD --key-pass env:ANDROID_KEY_PASSWORD --out "$out" "$work/aligned.apk"
"$tools/apksigner" verify --verbose --print-certs "$out"
"$tools/zipalign" -c -P 16 4 "$out"
"$tools/aapt" dump badging "$out" > "$work/badging"
grep "^package: name='com.nepalitools.suite'" "$work/badging"
grep '^launchable-activity:' "$work/badging"
unzip -Z1 "$out" > "$work/files"
for abi in arm64-v8a armeabi-v7a x86 x86_64; do
  grep -Fx "lib/$abi/libnepali_tools_lib.so" "$work/files"
done
sha256sum "$out"
