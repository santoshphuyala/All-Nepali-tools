const fs = require('fs');
const files = fs.readdirSync('.').filter(f => f.endsWith('.html') && !f.startsWith('_') && f !== 'Nepali_Tools_All_in_One.html');
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  const inputs = (s.match(/<input\b/g) || []).length;
  const selects = (s.match(/<select\b/g) || []).length;
  const tas = (s.match(/<textarea\b/g) || []).length;
  const nums = (s.match(/type="number"/g) || []).length;
  const dates = (s.match(/type="date"/g) || []).length;
  const datalists = (s.match(/<datalist/g) || []).length;
  const quick = /quick|⚡|preset|template|chip/i.test(s) ? 'Y' : '-';
  console.log(`${f} | in:${inputs} sel:${selects} ta:${tas} num:${nums} date:${dates} dl:${datalists} quickish:${quick}`);
}
