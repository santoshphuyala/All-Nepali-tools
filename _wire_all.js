const fs=require('fs');
const jobs=[
 ['Insurance Policy Reminder.html','ins'],
 ['Agreement Renewal Tracker.html','agr'],
 ['Office_Organiser.html','off'],
 ['Kharcha_Tracker.html','kha'],
 ['FD_Manager_Nepal.html','fdm'],
 ['To-Do Manager.html','td'],
 ['Trip_Expense_Splitter.html','trip'],
 ['MedBox.html','med'],
 ['final Nepali Calendar (BS_AD).html','cal'],
 ['TDS_VAT_Calculator.html','tds'],
 ['Nepali_EMI_Loan_Calculator_BS.html','emi'],
 ['Bank_Interest_Calculator.html','bank'],
];
const tail='</body></html>';
jobs.forEach(([f,ns])=>{
  let s=fs.readFileSync(f,'utf8');
  if(s.includes('_qa.js')){console.log('skip',f);return}
  const add='<script src="_qa.js"></script>\n<script>QA.wire({auto:true,ns:"'+ns+'"});</script>\n';
  const i=s.lastIndexOf(tail);
  if(i<0){console.log('NO TAIL',f);return}
  s=s.slice(0,i)+add+s.slice(i);
  fs.writeFileSync(f,s);
  console.log('wired',f);
});
