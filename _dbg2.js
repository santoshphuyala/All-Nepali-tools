const fs = require('fs');
const fp = 'FD_Manager_Nepal.html';
let s = fs.readFileSync(fp, 'utf8');
const dbg = '<script>window.addEventListener("error",function(e){document.title="JSERR:"+(e.message||e.type)+" @"+(e.lineno||"?")+":"+(e.colno||"?")});</' + 'script>';
const anchor = '<script src="bs_cal_data.js"></' + 'script>';
s = s.replace(anchor, dbg + anchor);
fs.writeFileSync(fp, s, 'utf8');
console.log('ok', s.includes('JSERR'));
