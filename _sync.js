const fs = require('fs');
const path = require('path');
const D = __dirname;
const files = [
 'index.html','Nepali_Tools_All_in_One.html','sw.js','manifest.webmanifest',
 'base.css','dashboard.css','tools.css','features.css','plan1.css','np-shell.js','dashboard.js','date-converter.js','backup-auto.js','dashboard-features.js','dashboard-ai.js',
 ...fs.readdirSync(path.join(D, 'assets')).map(name => path.join('assets', name)),
 'bs_cal_data.js','bs_calendar_2000_2199.json','_qa.js','_kpost.js',
 'Nepali_Font_Converter_v4.html','Nepali_Typing_Practice.html','rupees-in-words.html','Trip_Expense_Splitter.html',
 'Kharcha_Tracker.html','Bills_Renewals_Tracker.html','MedBox.html','vehicle-tracker.html',
 'To-Do Manager.html','Engineering Unit Converter.html','final Nepali Calendar (BS_AD).html',
 'FD_Manager_Nepal.html','Agreement Renewal Tracker.html','Insurance Policy Reminder.html',
 'Bank_Interest_Calculator.html','Nepali_EMI_Loan_Calculator_BS.html','TDS_VAT_Calculator.html',
 'Nepali_Land_Measurement_Converter.html','Office_Organiser.html','NFRS16_Lease_Calculator_BS.html','FD_Manager_Pro.html','Household_Tracker.html'
];
// The native build imports the allowlist without running the legacy copy step.
module.exports = files;
if (require.main === module) {
  const targets = [
   'android-build/www',
   'android-build/android/app/src/main/assets/public',
   '_backup/web',
   'desktop-tauri/ui'
  ];
  let n = 0, miss = [];
  for (const f of files) {
    const src = path.join(D, f);
    if (!fs.existsSync(src)) { miss.push(f); continue; }
    for (const t of targets) {
      const dst = path.join(D, t, f);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
      n++;
    }
  }
  console.log('copied', n, 'files;', miss.length ? 'MISSING: ' + miss.join(', ') : 'all present');
}
