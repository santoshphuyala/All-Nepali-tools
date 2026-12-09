const fs=require('fs');
const files=['Insurance Policy Reminder.html','Kharcha_Tracker.html','Trip_Expense_Splitter.html','MedBox.html','final Nepali Calendar (BS_AD).html','TDS_VAT_Calculator.html','Nepali_EMI_Loan_Calculator_BS.html','FD_Manager_Nepal.html','Bank_Interest_Calculator.html','Agreement Renewal Tracker.html','Office_Organiser.html','To-Do Manager.html'];
files.forEach(f=>{
  const s=fs.readFileSync(f,'utf8');
  const ids=[...new Set([...s.matchAll(/id=["'`]([A-Za-z_][\w-]*)["'`]/g)].map(m=>m[1]))].filter(i=>/^(f_|e_|in_|q_|t_|p_|m_|d_|a_|n_|c_|b_|s_|x_|i_|u_|v_)/.test(i)).slice(0,45);
  const saves=[...new Set([...s.matchAll(/function\s+(save\w*|add\w*|submit\w*)\s*\(/g)].map(m=>m[1]))].slice(0,8);
  console.log('===',f);
  console.log(' ids:',ids.join(','));
  console.log(' fns:',saves.join(','));
});
