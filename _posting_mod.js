/* ---------- Interest posting reconciliation (BS fiscal year) ---------- */
const midx=(y,m)=>(y-Y0)*12+m-1;
const ymOf=k=>({y:Y0+Math.floor(k/12),m:k%12+1});
const FYM=[4,5,6,7,8,9,10,11,12,1,2,3];
const FYK=(fy,i)=>{const m=FYM[i];return midx(m<=3?fy+1:fy,m)};
const FYQ=[[0,1,2],[3,4,5],[6,7,8],[9,10,11]];
const FYLabel=fy=>fy+'/'+String((fy+1)%100).padStart(2,'0');
const BSNM=(y,m)=>BSN[m-1]+' '+y;
const PST={pend:'Pending',ok:'Matched',diff:'Difference',rec:'Recorded'};
function pStat(r){if(r.act===null||r.act===undefined)return'pend';return r.exp>0?(Math.abs(r.act-r.exp)<=1?'ok':'diff'):'rec'}
const pmsg=t=>{$('#postMsg').textContent=t||''};
/* per-BS-month gross interest accrual map (month idx -> {int}) */
function monthAccrual(o){
  const out={};
  if(o.basis==='bs'){const c=calcBS(o);if(c&&c.mon){c.mon.forEach(z=>{if(z.int)out[z.k]={int:z.int}});return out}}
  const c=calc(o)||{rows:[]};let prev=ad2bs(o.start);
  c.rows.forEach(x=>{const cb=ad2bs(iso(x.d));if(!cb)return;
    const i1=midx(cb.y,cb.m),i0=prev?midx(prev.y,prev.m):i1,span=Math.max(1,i1-i0);
    for(let k=i0+1;k<=i1;k++){const a=out[k]||(out[k]={int:0});a.int+=x.int/span}
    prev=cb});
  return out;
}
function periodExpected(o,spec,acc){
  const R={gross:0,tax:0,net:0},add=(k,f)=>{const a=acc[k];if(!a||!a.int)return;const g=a.int*(f==null?1:f);R.gross+=g;R.tax+=g*(o.tds||5)/100};
  if(spec.g==='m')add(spec.k);
  else if(spec.g==='q')FYQ[spec.q-1].forEach(i=>add(FYK(spec.fy,i)));
  else if(spec.g==='a')for(let i=0;i<12;i++)add(FYK(spec.fy,i));
  else if(spec.g==='r'&&spec.s&&spec.e){
    const s0=bsDay({y:spec.s[0],m:spec.s[1],d:spec.s[2]}),e0=bsDay({y:spec.e[0],m:spec.e[1],d:spec.e[2]});
    for(let k=0;k<NM;k++){const ms=MS[k],me=MS[k+1]-1;if(me<s0||ms>e0)continue;const ov=Math.min(e0,me)-Math.max(s0,ms)+1;if(ov>0)add(k,ov/(me-ms+1))}
  }
  R.net=R.gross-R.tax;return R;
}
const specKey=s=>s.g==='m'?'p:m:'+ymOf(s.k).y+'-'+String(ymOf(s.k).m).padStart(2,'0'):s.g==='q'?'p:q:'+s.fy+'-'+s.q:s.g==='a'?'p:a:'+s.fy:'p:r:'+s.s.join('-')+'_'+s.e.join('-');
function specLabel(s){
  if(s.g==='m'){const b=ymOf(s.k);return BSNM(b.y,b.m)}
  if(s.g==='q')return 'Q'+s.q+' · FY '+FYLabel(s.fy);
  if(s.g==='a')return 'FY '+FYLabel(s.fy);
  return s.s[2]+' '+BSN[s.s[1]-1]+' '+s.s[0]+' – '+s.e[2]+' '+BSN[s.e[1]-1]+' '+s.e[0]+' BS';
}
function specEndAD(s){
  if(s.g==='m'){const b=ymOf(s.k);return bs2adISO(b.y,b.m,bsDim(b.y,b.m))}
  if(s.g==='q'||s.g==='a'){const k=FYK(s.fy,s.g==='q'?FYQ[s.q-1][2]:11),b=ymOf(k);return bs2adISO(b.y,b.m,bsDim(b.y,b.m))}
  if(s.g==='r')return bs2adISO(s.e[0],s.e[1],s.e[2]);
  return'';
}
function manSpec(){
  const s=[+$('#pSy').value,+$('#pSm').value,+$('#pSd').value],e=[+$('#pEy').value,+$('#pEm').value,+$('#pEd').value];
  if(s[0]<Y0||s[0]>=Y0+BSD.length||e[0]<Y0||e[0]>=Y0+BSD.length)return null;
  if(s[1]<1||s[1]>12||e[1]<1||e[1]>12)return null;
  if(!(s[2]>=1&&s[2]<=bsDim(s[0],s[1])&&e[2]>=1&&e[2]<=bsDim(e[0],e[1])))return null;
  const s0=bsDay({y:s[0],m:s[1],d:s[2]}),e0=bsDay({y:e[0],m:e[1],d:e[2]});
  if(!(s0>=0&&e0>=0&&e0>=s0))return null;
  return{g:'r',s,e,ord:0};
}
function curSpecs(){
  const fy=+$('#pFy').value,dur=$('#pDur').value,ctx=$('#pCtx').value;
  if(!fy)return[];
  if(dur==='a')return[{g:'a',fy,ord:0}];
  if(dur==='q')return[{g:'q',fy,q:Math.min(4,Math.max(1,+ctx||1)),ord:Math.min(4,Math.max(1,+ctx||1))-1}];
  if(dur==='r'){const sp=manSpec();return sp?[sp]:[]}
  const ms=[];for(let i=0;i<12;i++){const k=FYK(fy,i),b=ymOf(k);ms.push({g:'m',k,ord:i,per:b.y+'-'+String(b.m).padStart(2,'0')})}
  if(ctx&&ctx!=='all'){const hit=ms.find(x=>x.per===ctx);return hit?[hit]:[]}
  return ms;
}
const allSpecs=()=>{const d=$('#pDur').value,fy=+$('#pFy').value;if(!fy)return[];
  if(d==='a')return[{g:'a',fy,ord:0}];
  if(d==='q')return[1,2,3,4].map(q=>({g:'q',fy,q,ord:q-1}));
  if(d==='r')return[];
  const out=[];for(let i=0;i<12;i++)out.push({g:'m',k:FYK(fy,i),ord:i});return out};
/* migrate legacy psts (schedule-row keys / old manual keys) to period keys */
function migPsts(o){
  if(!Array.isArray(o.psts)||o.pstsM2)return false;
  const keep=[];
  o.psts.forEach(p=>{
    if(p&&typeof p==='object'&&typeof p.k==='string'&&p.k.indexOf('p:')===0){keep.push(p);return}
    const per=String(p&&p.per||''),mm=per.match(/^(\d{4})-(\d{2})$/),dk=String(p&&p.k||'').match(/^i\|(\d{4}-\d{2}-\d{2})$/);
    let pk=null;
    if(mm)pk='p:m:'+per;
    else if(dk){const b=ad2bs(dk[1]);if(b)pk='p:m:'+b.y+'-'+String(b.m).padStart(2,'0')}
    if(pk){const pr=pk.slice(4).split('-').map(Number);keep.push({k:pk,per:BSNM(pr[0],pr[1]),act:p.act!=null?+p.act:null,dt:p.dt||'',note:p.note||''})}});
  o.psts=keep;o.pstsM2=1;return true;
}
function postRows(){
  const out=[],specs=curSpecs(),fdF=$('#pFd').value,stF=$('#pSt').value;
  if(!specs.length)return out;
  const accs=new Map(),accOf=o=>{let a=accs.get(o.id);if(!a){a=monthAccrual(o);accs.set(o.id,a)}return a};
  fds.forEach(o=>{
    if(fdF&&String(o.id)!==fdF)return;
    const acc=accOf(o);
    specs.forEach(sp=>{
      const exp=periodExpected(o,sp,acc),key=specKey(sp);
      const rec=(o.psts||[]).find(q=>q.k===key);
      const r={o,spec:sp,key,per:specLabel(sp),ord:sp.ord,gross:+exp.gross.toFixed(2),tax:+exp.tax.toFixed(2),exp:+exp.net.toFixed(2),act:rec&&rec.act!=null?+rec.act:null,dt:rec?rec.dt||'':'',note:rec?rec.note||'':'',hasP:!!rec};
      r.st=pStat(r);if(!stF||r.st===stF)out.push(r)})});
  out.sort((a,b)=>a.ord-b.ord||String(a.o.bank).localeCompare(String(b.o.bank)));
  return out;
}
function postRowHTML(r){
  const o=r.o,diff=r.act!=null?+(r.act-r.exp).toFixed(2):null;
  const stC={pend:'var(--mut)',ok:'var(--ok)',diff:'var(--acc)',rec:'var(--acc2)'}[r.st];
  return '<tr data-fid="'+o.id+'" data-k="'+esc(r.key)+'" data-per="'+esc(r.per)+'"><td><b>'+esc(o.bank)+'</b><div class="sub">'+esc(o.holder||'')+(o.tag?' · '+esc(o.tag):'')+'</div></td><td>'+(r.gross?NPR(r.gross):'—')+'</td><td style="text-align:right">'+(r.tax?NPR(r.tax):'—')+'</td><td style="text-align:right"><b>'+(r.exp?NPR(r.exp):'—')+'</b></td><td><input class="pAct" style="width:96px" inputmode="decimal" value="'+(r.act==null?'':r.act)+'" placeholder="0.00"></td><td><input class="pDt" type="date" value="'+(r.dt||'')+'"></td><td style="text-align:right;color:'+(diff===null?'var(--mut)':diff?'var(--acc)':'var(--ok)')+'">'+(diff===null?'—':(diff>0?'+':'')+NF(diff))+'</td><td><span class="badge" style="color:'+stC+'">'+PST[r.st]+'</span></td><td><input class="pNote" style="width:100px" value="'+esc(r.note||'')+'" placeholder="note"></td><td>'+(r.hasP?'<button class="btn ghost pDel" data-k="'+esc(r.key)+'" style="width:auto;padding:3px 8px;font-size:11px">✕</button>':'')+'</td></tr>';
}
function renderPost(){
  let mg=false;fds.forEach(o=>{if(migPsts(o))mg=true});if(mg)persist();
  const rows=postRows(),tot=fds.reduce((s,o)=>s+(o.psts||[]).length,0);
  const tbn=$$('.tabs button[data-t=post]')[0];if(tbn)tbn.textContent='Posting'+(tot?' ('+tot+')':'');
  const cur=$('#pFd').value;
  $('#pFd').innerHTML='<option value="">All FDs</option>'+fds.map(o=>'<option value="'+o.id+'"'+(String(o.id)===cur?' selected':'')+'>'+esc(o.bank+(o.holder?' · '+o.holder:'')+' · '+NPR(o.P))+'</option>').join('');
  let ex=0,ac=0,dif=0,pend=0,ok=0,diffN=0;
  rows.forEach(r=>{ex+=r.exp;if(r.act!=null){ac+=r.act;if(r.st==='ok')ok++;else if(r.st==='diff'){dif+=r.act-r.exp;diffN++}}else pend++});
  $('#pSum').innerHTML=rows.length?'<div><b>'+NPR(ex)+'</b><span>Expected net</span></div><div><b>'+NPR(ac)+'</b><span>Actual posted</span></div><div><b style="color:'+(dif?'var(--acc)':'inherit')+'">'+NPR(dif)+'</b><span>Difference ('+diffN+')</span></div><div><b>'+pend+'</b><span>Pending · '+ok+' matched</span></div>':'';
  if(!fds.length){$('#postList').innerHTML='<div class="card empty"><span>No FDs yet — add one in the Add tab.</span></div>';return}
  if(!rows.length){$('#postList').innerHTML='<div class="card empty"><span>No postings in this selection.</span></div>';return}
  const groups=[];rows.forEach(r=>{let g=groups[groups.length-1];if(!g||g.key!==r.key){g={key:r.key,per:r.per,ord:r.ord,rows:[],ex:0,ac:0,d:0};groups.push(g)}g.rows.push(r);g.ex+=r.exp;if(r.act!=null){g.ac+=r.act;g.d+=r.act-r.exp}});
  $('#postList').innerHTML='<div class="tw"><table style="min-width:1020px">'+groups.map(g=>'<tr><td colspan="11" style="background:var(--soft);font-weight:700">'+esc(g.per)+'<span class="ad" style="font-weight:400"> · exp '+NPR(g.ex)+' · posted '+NPR(g.ac)+' · diff '+NPR(g.d)+'</span></td></tr>'+g.rows.map(postRowHTML).join('')).join('')+'</table></div>';
}
$('#postList').addEventListener('change',e=>{
  const inp=e.target.closest('.pAct,.pDt,.pNote');if(!inp)return;
  const tr=inp.closest('tr[data-k]');if(!tr)return;
  const o=fds.find(x=>String(x.id)===tr.dataset.fid);if(!o)return;
  const k=tr.dataset.k,p=o.psts||(o.psts=[]);
  let rec=p.find(q=>q.k===k);
  if(!rec){rec={k,per:tr.dataset.per||'',act:null,dt:'',note:''};p.push(rec)}
  if(inp.classList.contains('pAct')){const v=parseFloat(String(inp.value).replace(/,/g,''));rec.act=isNaN(v)?null:Math.round(v*100)/100}
  else if(inp.classList.contains('pDt'))rec.dt=inp.value;
  else rec.note=inp.value;
  if(rec.act==null&&!rec.dt&&!rec.note)p.splice(p.indexOf(rec),1);
  persist();renderPost();
});
$('#postList').addEventListener('click',e=>{
  const b=e.target.closest('.pDel');if(!b)return;
  const tr=b.closest('tr[data-k]');if(!tr)return;
  const o=fds.find(x=>String(x.id)===tr.dataset.fid);if(!o)return;
  if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Sure?';setTimeout(()=>{b.dataset.sure='';b.textContent='✕'},3000);return}
  o.psts=(o.psts||[]).filter(q=>q.k!==b.dataset.k);persist();renderPost();
});
function postSpecs(list){
  const accs=new Map(),accOf=o=>{let a=accs.get(o.id);if(!a){a=monthAccrual(o);accs.set(o.id,a)}return a};
  let n=0,sk=0;
  list.forEach(sp=>{const key=specKey(sp),label=specLabel(sp),dt=specEndAD(sp);
    fds.forEach(o=>{if(!(o.P>0))return;
      const exp=periodExpected(o,sp,accOf(o));
      if(!(exp.gross>0||exp.net>0)){sk++;return}
      const p=o.psts||(o.psts=[]);let rec=p.find(q=>q.k===key);
      if(rec&&rec.act!=null){sk++;return}
      if(!rec){rec={k:key,per:label,act:null,dt:'',note:''};p.push(rec)}
      rec.act=+exp.net.toFixed(2);if(!rec.dt)rec.dt=dt;n++})});
  if(n||sk){persist();renderPost();pmsg('Posted '+n+' posting(s)'+(list.length>1?' across '+list.length+' periods':'')+(sk?' · '+sk+' skipped (already posted / no interest)':'')+'.')}
  else pmsg('Nothing to post — no expected interest in this selection.');
}
$('#pAll').onclick=()=>{const l=allSpecs();if(!l.length)return pmsg('Manual range: enter actual amounts per row.');postSpecs(l)};
[['pQ1',1],['pQ2',2],['pQ3',3],['pQ4',4]].forEach(([id,q])=>{$('#'+id).onclick=()=>{const fy=+$('#pFy').value;if(!fy)return;postSpecs([{g:'q',fy,q,ord:q-1}]);$('#pDur').value='q';$('#pCtx').value=String(q);fillCtx();renderPost()}});
/* period selects */
function fillCtx(){
  const dur=$('#pDur').value,fy=+$('#pFy').value,ctx=$('#pCtx'),old=ctx.value;
  $('#pMan').style.display=dur==='r'?'flex':'none';
  if(dur==='r'){ctx.style.display='none';fillManDates();updManAD();return}
  ctx.style.display='';
  if(dur==='m'){let h='<option value="all">All 12 months</option>';for(let i=0;i<12;i++){const k=FYK(fy,i),b=ymOf(k),per=b.y+'-'+String(b.m).padStart(2,'0');h+='<option value="'+per+'"'+(per===old?' selected':'')+'>'+BSNM(b.y,b.m)+'</option>'}ctx.innerHTML=h}
  else if(dur==='q'){ctx.innerHTML=[1,2,3,4].map(q=>'<option value="'+q+'"'+(String(q)===old?' selected':'')+'>Q'+q+' · '+BSN[FYM[(q-1)*3]-1]+'–'+BSN[FYM[q*3-1]-1]+'</option>').join('')}
  else{ctx.innerHTML='<option value="">FY '+FYLabel(fy)+'</option>'}
}
function fillSide(p,cur){
  const y=$('#'+p+'y'),m=$('#'+p+'m'),d=$('#'+p+'d');
  if(!y.options.length){y.innerHTML=Array.from({length:BSD.length},(_,i)=>'<option value="'+(Y0+i)+'">'+(Y0+i)+'</option>').join('');m.innerHTML=BSN.map((n,i)=>'<option value="'+(i+1)+'">'+n+'</option>').join('')}
  if(cur){y.value=cur[0];m.value=cur[1]}
  const n=bsDim(+y.value,+m.value),keep=d.value;let h='';for(let i=1;i<=n;i++)h+='<option value="'+i+'"'+(cur?(cur[2]===i?' selected':''):(+keep===i?' selected':''))+'>'+i+'</option>';d.innerHTML=h;d.value=cur?Math.min(cur[2],n):Math.min(Math.max(1,+keep||1),n);
}
function fillManDates(){const fy=+$('#pFy').value;if(!fy)return;const e=FYK(fy,11),eb=ymOf(e);fillSide('pS',[fy,4,1]);fillSide('pE',[eb.y,eb.m,bsDim(eb.y,eb.m)])}
function updManAD(){const sp=manSpec();$('#pAd').textContent=sp?('AD: '+(bs2adISO(sp.s[0],sp.s[1],sp.s[2])?fmt(pd(bs2adISO(sp.s[0],sp.s[1],sp.s[2]))):'—')+' → '+(bs2adISO(sp.e[0],sp.e[1],sp.e[2])?fmt(pd(bs2adISO(sp.e[0],sp.e[1],sp.e[2]))):'—')):'pick a valid BS range'}
['pSy','pSm','pEy','pEm'].forEach(id=>$('#'+id).addEventListener('change',()=>{fillSide(id[1]==='S'?'pS':'pE');updManAD();renderPost()}));
['pSd','pEd'].forEach(id=>$('#'+id).addEventListener('change',()=>{updManAD();renderPost()}));
$('#pXls').addEventListener('click',()=>{
  const rows=postRows();if(!rows.length)return pmsg('Nothing to export in the current selection.');
  if(!window.XLSX)return pmsg('Excel library did not load.');
  const TY={m:'Month',q:'Quarter',a:'Annual',r:'Manual range'};
  const A=rows.map(r=>{const ed=specEndAD(r.spec);return{Period:r.per,'Period end (BS)':ed?bst(ed):'','Period end (AD)':ed||'','Duration':TY[r.spec.g]||'','BS year':$('#pFy').value,'Bank':r.o.bank,Holder:r.o.holder||'','FD ID':r.o.src||r.o.id,'Gross interest':r.gross||'','TDS':r.tax||'','Expected net':r.exp||'','Actual posted':r.act==null?'':r.act,'Credit date':r.dt,'Difference':r.act==null?'':+(r.act-r.exp).toFixed(2),Status:PST[r.st],'Note':r.note}});
  const g={};rows.forEach(r=>{const z=g[r.key]||(g[r.key]={per:r.per,e:0,a:0,n:0});z.e+=r.exp;if(r.act!=null)z.a+=r.act;z.n++});
  const S=Object.keys(g).map(k=>({Period:g[k].per,'Expected net':+g[k].e.toFixed(2),'Actual posted':+g[k].a.toFixed(2),'Difference':+(g[k].a-g[k].e).toFixed(2),Rows:g[k].n}));
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(A),'Postings');
  XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(S),'By Period');
  const blob=new Blob([XLSX.write(wb,{type:'array',bookType:'xlsx'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download='fd-interest-postings-'+iso(new Date())+'.xlsx';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);pmsg('Exported postings Excel ('+rows.length+' rows).');
});
$('#pPdf').addEventListener('click',async()=>{
  const rows=postRows();if(!rows.length)return pmsg('Nothing to export in the current selection.');
  const J=window.jspdf&&window.jspdf.jsPDF;if(!J)return pmsg('PDF library did not load.');
  const ne=LANG==='ne',d=new J({unit:'mm',format:'a4'}),K6=6,L=s=>ne?dg(tr(s)):s,D=v=>ne?dg(String(v)):String(v),N2=n=>D(NF(n)),T=day0();
  const DUR={m:'Monthly',q:'Quarterly',a:'Annual',r:'Manual BS dates'};
  let cv,cx,y=16;
  const open=()=>{if(!ne)return;cv=document.createElement('canvas');cv.width=210*K6;cv.height=297*K6;cx=cv.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,cv.width,cv.height);cx.fillStyle='#111'};
  const flush=()=>{if(ne)d.addImage(cv.toDataURL('image/jpeg',.92),'JPEG',0,0,210,297)};
  const tx=(s,x,z,b,al)=>{s=String(s);if(!ne){d.setFont('helvetica',b?'bold':'normal');d.setFontSize(z);d.text(s,x,y,al?{align:al}:undefined);return}cx.font=(b?'bold ':'')+Math.round(z*2.117)+'px "Noto Sans Devanagari",Mangal,system-ui,sans-serif';cx.textAlign=al||'left';cx.fillText(s,x*K6,y*K6)};
  const nl=h=>{y+=h;if(y>272){flush();d.addPage();open();y=16}};
  open();
  tx(L('Interest Posting Reconciliation'),10,18,1);nl(7);
  tx(((PROFS.find(p=>p.id===PID)||{}).name||'')+'  |  '+L(DUR[$('#pDur').value]||'')+'  |  '+L('FY')+' '+FYLabel(+$('#pFy').value)+'  |  '+L('Generated')+': '+(ne?D(iso(T)):fmt(T))+' AD  |  '+D(bst(iso(T)))+' BS  |  '+L('Amounts in Rs'),10,8);nl(9);
  let ex=0,ac=0,dif=0,pend=0;rows.forEach(r=>{ex+=r.exp;if(r.act!=null){ac+=r.act;if(r.st==='diff')dif+=r.act-r.exp}else pend++});
  tx(L('Expected')+': '+N2(ex)+'    '+L('Posted')+': '+N2(ac)+'    '+L('Difference')+': '+N2(dif)+'    '+L('Pending')+': '+D(pend),10,10,1);nl(9);
  tx(L('Bank / FD'),10,9,1);tx(L('Period (BS)'),62,9,1);tx(L('Expected net'),118,9,1,'right');tx(L('Actual'),148,9,1,'right');tx(L('Diff'),172,9,1,'right');tx(L('Status'),196,9,1,'right');nl(2);
  rows.forEach(r=>{const df=r.act!=null?+(r.act-r.exp).toFixed(2):null;
    tx(String(r.o.bank+' '+(r.o.holder||'')).slice(0,24),10,8);tx(String(r.per).slice(0,30),62,8);tx(N2(r.exp),118,8,0,'right');tx(r.act==null?'—':N2(r.act),148,8,0,'right');tx(df==null?'—':D((df>0?'+':'')+NF(df)),172,8,0,'right');tx(D(PST[r.st]),196,8,0,'right');nl(5.2)});
  flush();
  await saveFile('fd-postings-'+iso(T)+(ne?'-ne':'')+'.pdf',d.output('arraybuffer'));pmsg('Exported postings PDF ('+rows.length+' rows).');
});
/* FY + duration wiring */
(function(){
  const b=ad2bs(iso(day0()))||{y:Y0,m:6},fy=b.m>=4?b.y:b.y-1;
  $('#pFy').innerHTML=Array.from({length:BSD.length-1},(_,i)=>{const y=Y0+i;return'<option value="'+y+'"'+(y===fy?' selected':'')+'>'+FYLabel(y)+'</option>'}).join('');
  $('#pDur').value='q';$('#pCtx').value='1';
  fillCtx();
  $('#pFy').onchange=()=>{fillCtx();renderPost()};
  $('#pDur').onchange=()=>{fillCtx();renderPost()};
  $('#pCtx').onchange=renderPost;$('#pSt').onchange=renderPost;$('#pFd').onchange=renderPost;
  renderPost();
})();
