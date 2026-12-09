const fs = require('fs');
const gp = 'android-build/android/app/build.gradle';
let g = fs.readFileSync(gp, 'utf8');
g = g.replace('versionCode 14', 'versionCode 15').replace(/versionName\s+['"][^'"]+['"]/, "versionName '1.6.6'");
fs.writeFileSync(gp, g);
console.log(g.match(/versionCode \d+|versionName ['"][^'"]+['"]/g));
// sw.js bump
const sp = 'sw.js';
let sw = fs.readFileSync(sp, 'utf8');
sw = sw.replace(/np-v\d+/, 'np-v18');
fs.writeFileSync(sp, sw);
console.log(sw.match(/np-v\d+/)[0]);
