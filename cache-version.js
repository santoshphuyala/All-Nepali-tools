// Derive the service-worker cache version from the worker itself and every file
// it precaches, so a stale cache cannot ship because a number was not bumped by
// hand. Only the app shell (CORE) is hashed: tool pages and libraries are fetched
// network-first and cached as they are opened, so they refresh on the next visit
// without invalidating the whole cache.
//
//   node cache-version.js           regenerate the version in sw.js
//   node cache-version.js --check   fail if sw.js is stale (runs in npm test)
const fs = require('node:fs');
const crypto = require('node:crypto');
const vm = require('node:vm');
const path = require('node:path');

const file = path.join(__dirname, 'sw.js');
const source = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const versionLine = /const VERSION = PREFIX \+ '[^']*';/;
const coreList = source.match(/const CORE = (\[[\s\S]*?\]);/);
if (!versionLine.test(source) || !coreList) {
  throw new Error('Could not find the service worker cache version or CORE list');
}

// A Windows checkout rewrites line endings, so text is hashed with LF endings
// and binary files (icons, fonts) as raw bytes. Both platforms then agree.
function digest(buffer) {
  if (buffer.includes(0)) return buffer;
  return buffer.toString('utf8').replace(/\r\n/g, '\n');
}

const core = vm.runInNewContext(coreList[1]);
const hash = crypto.createHash('sha256');
// The version line is excluded from its own input, so hashing is stable.
hash.update(source.replace(versionLine, "const VERSION = PREFIX + '*';"));
for (const item of core) {
  // './' and the directory index resolve to index.html in the cache.
  const name = item === './' ? 'index.html' : decodeURIComponent(item);
  hash.update('\0' + item + '\0');
  hash.update(digest(fs.readFileSync(path.join(__dirname, name))));
}
const updated = source.replace(versionLine, `const VERSION = PREFIX + '${hash.digest('hex').slice(0, 16)}';`);

if (process.argv.includes('--check')) {
  if (updated !== source) {
    throw new Error('sw.js cache version is stale. Run node cache-version.js to regenerate it.');
  }
  console.log('sw.js cache version is up to date.');
} else {
  fs.writeFileSync(file, updated);
  console.log('sw.js cache version updated.');
}
