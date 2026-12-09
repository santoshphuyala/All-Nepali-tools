const fs = require('fs');
const fp = 'FD_Manager_Nepal.html';
let s = fs.readFileSync(fp, 'utf8');
const start = s.indexOf('/* ---------- Interest posting reconciliation');
const endMark = 'renderProfs();renderTpl();';
const end = s.indexOf(endMark, start);
if (start < 0 || end < 0) { console.log('markers not found', start, end); process.exit(1); }
const mod = fs.readFileSync('_posting_mod.js', 'utf8');
s = s.slice(0, start) + mod + '\n' + s.slice(end);
fs.writeFileSync(fp, s, 'utf8');
console.log('spliced ok, size', s.length);
