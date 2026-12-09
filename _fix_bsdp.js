// Fixes the injected BS picker: empty Clear/✕ labels (extra '' arg) and
// unreadable colors on dark-themed apps (var() fallbacks mismatched).
const fs = require('fs');
const path = require('path');
const D = __dirname;
const FILES = [
  'Agreement Renewal Tracker.html',
  'Kharcha_Tracker.html',
  'Office_Organiser.html',
  'FD_Manager_Nepal.html',
  'Bank_Interest_Calculator.html',
  'Bills_Renewals_Tracker.html',
  'Trip_Expense_Splitter.html'
];

const OLD_CSS = `.bsdp-pop{position:fixed;z-index:2147483000;width:238px;padding:10px;border-radius:12px;background:var(--card,#fff);color:var(--tx,#1c1c1e);border:1px solid var(--line,#ccc);box-shadow:0 10px 34px rgba(0,0,0,.28);font-size:13px}
.bsdp-pop .h{font-weight:700;margin-bottom:7px}
.bsdp-pop .r{display:flex;gap:5px}
.bsdp-pop select{flex:1;min-width:0;padding:6px 4px;font-size:13px;border-radius:8px;border:1px solid var(--line,#ccc);background:var(--card,#fff);color:inherit}
.bsdp-pop .ad{margin:8px 2px 0;font-size:12px;opacity:.8;min-height:15px}
.bsdp-pop .b{display:flex;gap:6px;margin-top:9px}
.bsdp-pop button{flex:1;padding:7px 4px;font-size:12px;border:0;border-radius:8px;background:var(--acc,#2563eb);color:#fff;cursor:pointer}
.bsdp-pop button.g{background:transparent;color:inherit;border:1px solid var(--line,#ccc)}`;

const NEW_CSS = `.bsdp-pop{position:fixed;z-index:2147483000;width:238px;padding:10px;border-radius:12px;background:#fff;color:#222;border:1px solid #c7cdd6;box-shadow:0 10px 34px rgba(0,0,0,.28);font-size:13px}
.bsdp-pop .h{font-weight:700;margin-bottom:7px}
.bsdp-pop .r{display:flex;gap:5px}
.bsdp-pop select{flex:1;min-width:0;padding:6px 4px;font-size:13px;border-radius:8px;border:1px solid #c7cdd6;background:#fff;color:#222}
.bsdp-pop .ad{margin:8px 2px 0;font-size:12px;color:#555;min-height:15px}
.bsdp-pop .b{display:flex;gap:6px;margin-top:9px}
.bsdp-pop button{flex:1;padding:7px 4px;font-size:12px;border:0;border-radius:8px;background:#2563eb;color:#fff;cursor:pointer}
.bsdp-pop button.g{background:#eef1f5;color:#222;border:1px solid #c7cdd6}`;

for (const f of FILES) {
  const fp = path.join(D, f);
  let s = fs.readFileSync(fp, 'utf8');
  let n = 0;
  if (s.includes(OLD_CSS)) { s = s.replace(OLD_CSS, NEW_CSS); n++; }
  s = s.replace(/E\('button','g','','Clear'\)/g, () => { n++; return "E('button','g','Clear')"; });
  s = s.replace(/E\('button','g','','\\u2715'\)/g, () => { n++; return "E('button','g','\\u2715')"; });
  fs.writeFileSync(fp, s, 'utf8');
  console.log(f, '→', n, 'fix(es)');
}
