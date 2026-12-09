const fs = require('fs');
const p = 'android-build/android/app/build.gradle';
let s = fs.readFileSync(p, 'utf8');
s = s.replace('versionCode 13', 'versionCode 14');
s = s.replace(/versionName\s+['"][^'"]+['"]/, "versionName '1.6.5'");
fs.writeFileSync(p, s);
console.log(s.match(/versionCode \d+|versionName ['"][^'"]+['"]/g));
