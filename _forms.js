const fs = require('fs');
const files = process.argv.slice(2);
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  const m = s.match(/<form[\s\S]*?<\/form>/g);
  console.log('=== ' + f);
  (m || []).forEach(x => console.log(x.slice(0, 1200).replace(/\s+/g, ' ')));
}
