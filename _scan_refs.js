const fs=require('fs');
const map={font:'Nepali_Font_Converter_v4.html',rupees:'rupees-in-words.html',trip:'Trip_Expense_Splitter.html',kharcha:'Kharcha_Tracker.html',bills:'Bills_Renewals_Tracker.html',medbox:'MedBox.html',vehicle:'vehicle-tracker.html',todo:'To-Do Manager.html',units:'Engineering Unit Converter.html',calendar:'final Nepali Calendar (BS_AD).html',fd:'FD_Manager_Nepal.html',agr:'Agreement Renewal Tracker.html',ins:'Insurance Policy Reminder.html',bankint:'Bank_Interest_Calculator.html',emi:'Nepali_EMI_Loan_Calculator_BS.html',tds:'TDS_VAT_Calculator.html',land:'Nepali_Land_Measurement_Converter.html',office:'Office_Organiser.html'};
const refs=new Set();
Object.values(map).forEach(f=>{
  const s=fs.readFileSync(f,'utf8');
  [...s.matchAll(/<script[^>]+src=["']([^"']+)["']/g)].forEach(m=>refs.add(m[1]));
});
console.log([...refs].join('\n'));
