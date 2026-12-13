// Keep the offline cache in sync with every precached resource and worker change.
const fs = require('node:fs');
const crypto = require('node:crypto');
const vm = require('node:vm');
const path = require('node:path');
const file = path.join(__dirname, 'sw.js');
const source = fs.readFileSync(file, 'utf8');
const version = /const VERSION = PREFIX \+ '[^']+';/;
const list = source.match(/const CORE = (\[[\s\S]*?\]);/);
if (!list || !version.test(source)) throw new Error('Could not find service worker cache metadata');
const core = vm.runInNewContext(list[1]);
const hash = crypto.createHash('sha256');
hash.update(source.replace(version, "const VERSION = PREFIX + '<generated>';"));
for (const item of core) {
  const name = item === './' ? 'index.html' : decodeURIComponent(item);
  hash.update('\0' + item + '\0');
  hash.update(fs.readFileSync(path.join(__dirname, name)));
}
const updated = source.replace(version, `const VERSION = PREFIX + '${hash.digest('hex').slice(0, 16)}';`);
if (process.argv.includes('--check')) {
  if (updated !== source) throw new Error('Service worker cache is stale. Run node cache-version.js');
} else {
  fs.writeFileSync(file, updated);
  console.log('Service worker cache version updated.');
}
