const fs=require('fs');
const jobs=[
 ['Agreement Renewal Tracker.html','agr'],
 ['Office_Organiser.html','off'],
 ['MedBox.html','med'],
 ['TDS_VAT_Calculator.html','tds'],
 ['Nepali_EMI_Loan_Calculator_BS.html','emi'],
 ['Bank_Interest_Calculator.html','bank'],
];
jobs.forEach(([f,ns])=>{
  let s=fs.readFileSync(f,'utf8');
  if(s.includes('_qa.js')){console.log('skip',f);return}
  const add='<script src="_qa.js"></script>\n<script>QA.wire({auto:true,ns:"'+ns+'"});</script>\n';
  const i=s.lastIndexOf('</body>');
  if(i<0){console.log('NO BODY',f);return}
  s=s.slice(0,i)+add+s.slice(i);
  fs.writeFileSync(f,s);
  console.log('wired',f);
});
