const fs=require('fs'),path=require('path'),{execSync}=require('child_process');
const D=__dirname;
const files=fs.readdirSync(D).filter(f=>f.endsWith('.html')&&!f.includes('All_in_One'));
let fail=0;
for(const f of files){
 const s=fs.readFileSync(path.join(D,f),'utf8');
 const scripts=[...s.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
 scripts.forEach((code,i)=>{
  const tmp=path.join(D,'_sc.js');fs.writeFileSync(tmp,code);
  try{execSync('node --check "'+tmp+'"',{stdio:'pipe'})}
  catch(e){fail++;console.log('FAIL',f,'script#'+i,':',String(e.stderr).split('\n').slice(0,4).join(' | '))}
 });
}
try{execSync('node --check "'+path.join(D,'bs_cal_data.js')+'"',{stdio:'pipe'});console.log('bs_cal_data.js OK')}catch(e){fail++;console.log('FAIL bs_cal_data.js')}
console.log(fail?fail+' failures':'ALL SYNTAX OK');
