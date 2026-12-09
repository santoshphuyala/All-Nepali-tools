const fs = require('fs');
const fp = 'FD_Manager_Nepal.html';
let s = fs.readFileSync(fp, 'utf8');
s = s.replace('document.title="JSERR:"+(e.message||e.type)', 'document.title="JSERR:"+(e.message||e.type)+" @"+(e.lineno||"?")+":"+(e.colno||"?")');
fs.writeFileSync(fp, s, 'utf8');
console.log('ok');
