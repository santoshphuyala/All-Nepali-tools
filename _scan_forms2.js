const fs = require('fs');
const files = ['Kharcha_Tracker.html','Bills_Renewals_Tracker.html','Insurance Policy Reminder.html','To-Do Manager.html','Trip_Expense_Splitter.html','MedBox.html','vehicle-tracker.html','Agreement Renewal Tracker.html','Office_Organiser.html','Nepali_EMI_Loan_Calculator_BS.html','TDS_VAT_Calculator.html','rupees-in-words.html','Nepali_Font_Converter_v4.html','Nepali_Land_Measurement_Converter.html','Engineering Unit Converter.html','final Nepali Calendar (BS_AD).html'];
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  const ph = [...s.matchAll(/placeholder="([^"]{3,60})"/g)].map(m => m[1]);
  const labels = [...s.matchAll(/<label[^>]*>([^<]{3,50})</g)].map(m => m[1].trim());
  console.log('\n=== ' + f);
  console.log('PH: ' + [...new Set(ph)].slice(0, 15).join(' | '));
  console.log('LB: ' + [...new Set(labels)].slice(0, 15).join(' | '));
}
