const fs = require('fs');
function show(f, needle, before, after, max) {
  const s = fs.readFileSync(f, 'utf8');
  console.log('====', f, '|', needle);
  const re = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
  let m, c = 0;
  while ((m = re.exec(s)) && c++ < (max || 15)) {
    console.log(' @' + m.index, s.slice(Math.max(0, m.index - (before || 60)), m.index + (after || 140)).replace(/\s+/g, ' '));
  }
}
show('Kharcha_Tracker.html', 'id="md"', 150, 300);
show('Kharcha_Tracker.html', "#md", 60, 160, 12);
show('Kharcha_Tracker.html', "getElementById('md')", 60, 160, 12);
show('FD_Manager_Nepal.html', 'id="modal"', 100, 300);
show('FD_Manager_Nepal.html', '#modal', 60, 160, 12);
show('Bank_Interest_Calculator.html', 'fdRenewModal', 60, 200, 15);
show('Trip_Expense_Splitter.html', 'id="dlg"', 80, 200);
show('Office_Organiser.html', 'hd', 0, 0, 0); // placeholder no-op
