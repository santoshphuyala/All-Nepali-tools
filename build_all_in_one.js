// Node port of build_all_in_one.py — regenerates Nepali_Tools_All_in_One.html
const fs = require('fs');
const path = require('path');
const D = __dirname;
const FILES = {
  font: 'Nepali_Font_Converter_v4.html',
  rupees: 'rupees-in-words.html',
  trip: 'Trip_Expense_Splitter.html',
  kharcha: 'Kharcha_Tracker.html',
  bills: 'Bills_Renewals_Tracker.html',
  medbox: 'MedBox.html',
  vehicle: 'vehicle-tracker.html',
  todo: 'To-Do Manager.html',
  units: 'Engineering Unit Converter.html',
  calendar: 'final Nepali Calendar (BS_AD).html',
  fd: 'FD_Manager_Nepal.html',
  agr: 'Agreement Renewal Tracker.html',
  ins: 'Insurance Policy Reminder.html',
  bankint: 'Bank_Interest_Calculator.html',
  emi: 'Nepali_EMI_Loan_Calculator_BS.html',
  tds: 'TDS_VAT_Calculator.html',
  land: 'Nepali_Land_Measurement_Converter.html',
  office: 'Office_Organiser.html'
};
const idx = fs.readFileSync(path.join(D, 'index.html'), 'utf8');
const ids = new Set([...idx.matchAll(/^\s*\{id:'(\w+)'/gm)].map(m => m[1]));
const fileKeys = new Set(Object.keys(FILES));
const missing = [...fileKeys].filter(k => !ids.has(k));
const extra = [...ids].filter(k => !fileKeys.has(k));
if (missing.length || extra.length) {
  console.error('Mismatch. In index not in FILES:', extra, 'In FILES not in index:', missing);
  process.exit(1);
}
const back = /<a class="(?:bk|back)" href="index\.html">[^<]*<\/a>\s*/g;
const localJs = {};
function inlineLocalScripts(html) {
  return html.replace(/<script\b[^>]*\bsrc="([^"]+\.js)"[^>]*>\s*<\/script>/gi, (m, src) => {
    if (/^[a-z]+:/i.test(src) || src.includes('/')) return m;
    if (!(src in localJs)) {
      const p = path.join(D, src);
      localJs[src] = fs.existsSync(p) ? fs.readFileSync(p, 'utf8').replace(/<\/script/gi, '<\\/script') : null;
    }
    return localJs[src] == null ? m : '<script>/* ' + src + ' */\n' + localJs[src] + '</script>';
  });
}
const bundle = {};
for (const [k, fn] of Object.entries(FILES)) {
  bundle[k] = inlineLocalScripts(fs.readFileSync(path.join(D, fn), 'utf8').replace(back, ''));
}
const js = JSON.stringify(bundle).replace(/<\//g, '<\\/');
const marker = '<script>\n/* To add a new tool';
if (!idx.includes(marker)) { console.error('marker not found in index.html'); process.exit(1); }
const out = idx.replace(marker, () => '<script>window.TOOL_HTML=' + js + ';</script>\n' + marker);
fs.writeFileSync(path.join(D, 'Nepali_Tools_All_in_One.html'), out, 'utf8');
console.log('Built Nepali_Tools_All_in_One.html', Math.round(out.length / 1024), 'KB');
