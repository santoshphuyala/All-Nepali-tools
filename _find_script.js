const fs = require('fs');
const s = fs.readFileSync('FD_Manager_Nepal.html', 'utf8');
const pX = s.indexOf("$('#pXls')");
console.log('pXls@', pX);
const re = /<\/script/gi;
let m;
while ((m = re.exec(s))) {
  if (Math.abs(m.index - pX) < 40000) console.log('script close @', m.index, 'dist', m.index - pX, JSON.stringify(s.slice(m.index - 50, m.index + 20)));
}
// also check for <!-- inside script region
const sc = s.lastIndexOf('<script', pX);
const ec = s.indexOf('</' + 'script>', pX);
console.log('script open before pXls @', sc, 'next close @', ec);
console.log('comment in region:', s.slice(sc, ec).includes('<!--'));
