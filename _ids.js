const fs = require('fs');
for (const f of process.argv.slice(2)) {
  const s = fs.readFileSync(f, 'utf8');
  const ids = [...new Set([...s.matchAll(/id="([^"]+)"/g)].map(m => m[1]))];
  const srcs = [...s.matchAll(/<script[^>]*src="([^"]+)"/g)].map(m => m[1]);
  console.log('=== ' + f);
  console.log('IDS: ' + ids.join(', '));
  console.log('SRC: ' + srcs.join(', '));
}
