const fs = require('fs');
const s = fs.readFileSync('_backup/web/FD_Manager_Nepal.html', 'utf8');
const re = /pXls|pPdf|postXls|postPdf/g;
let m;
while ((m = re.exec(s))) console.log(m.index, JSON.stringify(s.slice(m.index - 60, m.index + 80)));
