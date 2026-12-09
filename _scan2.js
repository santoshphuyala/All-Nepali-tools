const fs=require('fs');
const files=['Insurance Policy Reminder.html','Agreement Renewal Tracker.html','Office_Organiser.html','Kharcha_Tracker.html','FD_Manager_Nepal.html','To-Do Manager.html','Trip_Expense_Splitter.html','MedBox.html','final Nepali Calendar (BS_AD).html','TDS_VAT_Calculator.html','Nepali_EMI_Loan_Calculator_BS.html','Bank_Interest_Calculator.html'];
files.forEach(f=>{
  const s=fs.readFileSync(f,'utf8');
  const ids=[...new Set([...s.matchAll(/id="([A-Za-z_][\w-]*)"/g)].map(m=>m[1]))].filter(i=>/^(f_|e_|in_|q_|t_|p_|m_|d_|a_|n_|c_|b_|s_|x_|i_)/.test(i)).slice(0,40);
  const keys=[...new Set([...s.matchAll(/localStorage\.(?:get|set)Item\('([^']+)'/g)].map(m=>m[1]))].slice(0,10);
  const dlg=/dialog/.test(s)?'DLG':'nodlg';
  console.log('===',f,'|',dlg);
  console.log(' ids:',ids.join(','));
  console.log(' keys:',keys.join(','));
});
