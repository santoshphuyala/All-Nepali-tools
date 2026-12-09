const fs=require('fs'),path=require('path');
const D=__dirname;
const kh=fs.readFileSync(path.join(D,'Kharcha_Tracker.html'),'utf8');
const m=kh.match(/<\/script><script>\s*\/\* Download bridge[\s\S]*?<\/script>/);
if(!m){console.log('bridge not found');process.exit(1)}
const block=m[0].replace(/^<\/script><script>/,'<script>').replace(/<\/script>$/,'');
const files=['Bank_Interest_Calculator.html','Nepali_EMI_Loan_Calculator_BS.html','Nepali_Land_Measurement_Converter.html','TDS_VAT_Calculator.html','Office_Organiser.html'];
for(const f of files){const p=path.join(D,f);let s=fs.readFileSync(p,'utf8');
 if(s.includes('Download bridge')){console.log(f,'already has bridge');continue}
 const idx=s.lastIndexOf('</body>');
 if(idx<0){console.log(f,'NO </body>');continue}
 s=s.slice(0,idx)+block+'\n</body>'+s.slice(idx+7);
 fs.writeFileSync(p,s);console.log(f,'bridge injected');}
