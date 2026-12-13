# android-apktool — offline APK build for All Nepali Tools

Builds `All-Nepali-Tools.apk` (WebView shell loading `assets/index.html`, the
all-in-one bundle) **without the Android SDK or Gradle** — everything comes
from PyPI/npm/GitHub, which are reachable from this sandbox:

| Tool | Source | Notes |
|---|---|---|
| Java runtime | `pip install jdk4py` (in a venv) | Temurin JDK, provides `java` |
| apktool 2.4.1 | `npm pack apktool-jar` → `package/bin/apktool_2.4.1.jar` | bundles aapt + smali |
| signer | `npm install apk_sign_ts` | pure-TS JAR v1 + APK v2/v3 signer |
| key/cert | `openssl req -x509 …` | self-signed, 10000 days |

## Build

```sh
# 0. refresh the web bundle (from repo root)
node build_all_in_one.js && cp Nepali_Tools_All_in_One.html android-apktool/assets/index.html

# 1. toolchain (once)
python3 -m venv /tmp/jdkvenv && /tmp/jdkvenv/bin/pip install jdk4py
npm pack apktool-jar --pack-destination /tmp/android-build
tar xzf /tmp/android-build/apktool-jar-*.tgz -C /tmp/android-build
mkdir -p /tmp/android-build/signapp && cd /tmp/android-build/signapp && npm init -y && npm install apk_sign_ts
openssl req -x509 -newkey rsa:2048 -nodes -keyout /tmp/android-build/key.pem \
  -out /tmp/android-build/cert.pem -days 10000 -subj "/CN=All Nepali Tools"

# 2. build + sign (JAVA = venv jdk4py java-runtime/bin/java)
$JAVA -jar /tmp/android-build/package/bin/apktool_2.4.1.jar b android-apktool -o /tmp/android-build/unsigned.apk
node /tmp/android-build/signapp/sign.mjs   # writes All-Nepali-Tools.apk (see sign.mjs)
```

`sign.mjs` (in the signapp dir):

```js
import { readFileSync, writeFileSync } from 'node:fs';
import { ApkSigner, SigningKey } from 'apk_sign_ts';
const apk = new Uint8Array(readFileSync('/tmp/android-build/unsigned.apk'));
const signer = new ApkSigner({
  signingKey: SigningKey.fromPEM(readFileSync('/tmp/android-build/key.pem', 'utf8'),
                                 readFileSync('/tmp/android-build/cert.pem', 'utf8')),
  digestAlgorithm: 'SHA-256',
});
writeFileSync('/tmp/android-build/All-Nepali-Tools.apk', (await signer.sign(apk)).signedApk);
```

Notes:
- The APK is v1+v2 signed, `minSdk 21 / targetSdk 28`, package `np.allnalitools`,
  main activity `np.allnalitools.MainActivity` (hand-written smali: WebView,
  JS + DOM storage, internal-link WebViewClient, hardware back = WebView back).
- The pre-existing `android/` Capacitor project needs Gradle + Google Maven
  (network-blocked here); build it with `npm run native:android` on a normal machine.
- Keep `All-Nepali-Tools.apk` out of git.
