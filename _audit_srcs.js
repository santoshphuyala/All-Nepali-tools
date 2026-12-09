const fs = require('fs');
const path = require('path');
const D = __dirname;
const files = fs.readdirSync(D).filter(f => f.endsWith('.html'));
const local = new Set(fs.readdirSync(D));
for (const f of files) {
  const s = fs.readFileSync(path.join(D, f), 'utf8');
  const re = /<script[^>]+src=["']([^"']+)["']/gi;
  let m;
  while ((m = re.exec(s))) {
    const src = m[1];
    if (/^(https?:|data:|blob:|\/\/)/i.test(src)) continue;
    const name = decodeURIComponent(src.split(/[?#]/)[0]);
    const base = name.includes('/') ? name.split('/').pop() : name;
    if (!local.has(base) && !fs.existsSync(path.join(D, name))) {
      console.log('MISSING SCRIPT:', f, '->', src);
    }
  }
}
console.log('src check done');
