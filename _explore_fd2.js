const fs = require('fs');
const s = fs.readFileSync('FD_Manager_Nepal.html', 'utf8');
for (const needle of ["exJ", "app:", "fd-manager", "profiles"]) {
  let i = -1, c = 0;
  while ((i = s.indexOf(needle, i + 1)) >= 0 && c++ < 6) {
    console.log('---', needle, '@', i);
    console.log(s.slice(Math.max(0, i - 150), i + 350).replace(/\n/g, ' | '));
  }
}
const idx = fs.readFileSync('index.html', 'utf8');
const k = idx.indexOf('fd-nepal');
console.log('=== index fd-nepal ===');
console.log(idx.slice(Math.max(0, k - 600), k + 900).replace(/\n/g, ' | '));
