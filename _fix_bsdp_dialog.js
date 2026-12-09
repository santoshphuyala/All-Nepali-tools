// Fix: mount .bsdp-pop inside the nearest <dialog> ancestor (top-layer dialogs
// render above all position:fixed body children, making the popup unclickable).
// Also register the outside-click closer once globally instead of per-open.
const fs = require('fs');
const path = require('path');
const D = __dirname;
const FILES = [
  '_inject_bsdp.js',
  'Agreement Renewal Tracker.html',
  'Kharcha_Tracker.html',
  'Office_Organiser.html',
  'FD_Manager_Nepal.html',
  'Bank_Interest_Calculator.html',
  'Bills_Renewals_Tracker.html',
  'Trip_Expense_Splitter.html'
];
const OLD_MOUNT = 'document.body.appendChild(w);pop=w;';
const NEW_MOUNT = "(inp.closest('dialog')||document.body).appendChild(w);pop=w;";
const OLD_LISTENER = "setTimeout(function(){document.addEventListener('mousedown',docClick,true)},0)";
const KEY_LINE = "document.addEventListener('keydown',function(e){if(e.key==='Escape')close()});";

for (const f of FILES) {
  const fp = path.join(D, f);
  let s = fs.readFileSync(fp, 'utf8');
  let n = 0;
  if (s.includes(OLD_MOUNT)) { s = s.split(OLD_MOUNT).join(NEW_MOUNT); n++; }
  if (s.includes(OLD_LISTENER)) {
    s = s.split(OLD_LISTENER).join(''); n++;
    if (!s.includes("addEventListener('mousedown',docClick")) {
      s = s.split(KEY_LINE).join(KEY_LINE + "\ndocument.addEventListener('mousedown',docClick,true);"); n++;
    }
  }
  if (n) { fs.writeFileSync(fp, s, 'utf8'); }
  console.log(f, '->', n ? 'patched' : 'NO MATCH');
}
