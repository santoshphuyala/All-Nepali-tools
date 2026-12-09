const fs = require('fs');
for (const f of ['Bills_Renewals_Tracker.html', 'MedBox.html', 'FD_Manager_Nepal.html']) {
  const s = fs.readFileSync(f, 'utf8');
  const re = /\bid="([^"]+)"/g;
  let m;
  const pos = {};
  while ((m = re.exec(s))) (pos[m[1]] = pos[m[1]] || []).push(m.index);
  for (const k in pos) {
    if (pos[k].length > 1) {
      console.log('==', f, 'id="' + k + '" x' + pos[k].length);
      pos[k].forEach(i => console.log('   @' + i, JSON.stringify(s.slice(Math.max(0, i - 60), i + 40).replace(/\s+/g, ' '))));
    }
  }
}
