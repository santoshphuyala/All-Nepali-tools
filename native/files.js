// The browser files that the packaged apps ship. Kept in one place because the
// native build, the Android signing check and the tests all read the same list.
const fs = require('node:fs');
const path = require('node:path');
const D = path.resolve(__dirname, '..');
module.exports = [
  'index.html', 'Nepali_Tools_All_in_One.html', 'sw.js', 'manifest.webmanifest',
  'base.css', 'dashboard.css', 'tools.css', 'features.css', 'plan1.css', 'np-shell.js', 'dashboard.js',
  'date-converter.js', 'backup-auto.js', 'dashboard-features.js', 'dashboard-ai.js',
  ...fs.readdirSync(path.join(D, 'assets')).map(name => path.join('assets', name)),
  'bs_cal_data.js', 'bs_calendar_2000_2199.json', '_qa.js', '_kpost.js',
  'Nepali_Font_Converter_v4.html', 'Nepali_Typing_Practice.html', 'rupees-in-words.html', 'Trip_Expense_Splitter.html',
  'Kharcha_Tracker.html', 'Bills_Renewals_Tracker.html', 'MedBox.html', 'vehicle-tracker.html',
  'To-Do Manager.html', 'Engineering Unit Converter.html', 'final Nepali Calendar (BS_AD).html',
  'FD_Manager_Nepal.html', 'Agreement Renewal Tracker.html', 'Insurance Policy Reminder.html',
  'Bank_Interest_Calculator.html', 'Nepali_EMI_Loan_Calculator_BS.html', 'TDS_VAT_Calculator.html',
  'Nepali_Land_Measurement_Converter.html', 'Office_Organiser.html', 'NFRS16_Lease_Calculator_BS.html',
  'FD_Manager_Pro.html', 'Household_Tracker.html'
];
