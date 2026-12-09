const fs = require('fs');
const files = ['Kharcha_Tracker.html','FD_Manager_Nepal.html','Bank_Interest_Calculator.html','Trip_Expense_Splitter.html','Office_Organiser.html','Agreement Renewal Tracker.html','Bills_Renewals_Tracker.html'];
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  console.log('====', f);
  const re = /type=["']date["']/g;
  let m;
  while ((m = re.exec(s))) {
    const ctx = s.slice(Math.max(0, m.index - 140), m.index + 80).replace(/\s+/g, ' ');
    console.log('  @' + m.index, ctx.slice(-200));
  }
}
