#!/usr/bin/env bash
set -euo pipefail
[[ ${RUNNER_ENVIRONMENT:-} == github-hosted ]] || exit 1
app=$(node -p "require('./capacitor.config.json').appId")
adb shell svc wifi disable
adb shell svc data disable
adb install dist/Nepali-Tools-Android.apk
adb shell am start -W -n "$app/.MainActivity"
# A live Activity alone is not enough: confirm that the bundled dashboard
# rendered through the Android WebView without a development server.
for attempt in {1..12}; do
  if adb shell uiautomator dump /sdcard/screen.xml >/dev/null &&
     adb exec-out cat /sdcard/screen.xml | grep -E 'Nepali Calendar|Date converter|Search tools by name' >/dev/null; then
    echo 'Dashboard is visible on Android.'
    exit 0
  fi
  sleep 1
done
adb logcat -d -b crash -t 80
echo '::error::The installed dashboard was not visible in the Android accessibility tree.'
exit 1
